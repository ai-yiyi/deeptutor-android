/**
 * Lightweight WebSocket client for DeepTutor's turn protocol v2.0.
 * Ported (and trimmed) from web/features/chat/transport/TurnRuntimeClient.ts.
 *
 * Responsibilities: connect/auth, ordered delivery by seq, queue commands
 * until open, reconnect with backoff, resume an interrupted turn, cancel.
 */
import type {
  ClientCommand,
  ConnectionState,
  ServerEvent,
  StreamEvent,
} from "../protocol/types.ts";
import { buildResumeTurn } from "../protocol/commands.ts";
import { parseTurnEvent } from "../protocol/parse.ts";

export interface TurnClientOptions {
  /** Base server URL, e.g. http://192.168.1.10:8000 or https://dt.example.com */
  serverUrl: string;
  /** JWT token; appended as ?token= when auth is enabled on the server. */
  token?: string;
  onEvent: (event: ServerEvent) => void;
  onStateChange?: (state: ConnectionState) => void;
  onDiagnostic?: (message: string) => void;
  maxBufferedGap?: number;
  replayProbeDelayMs?: number;
  commandAckTimeoutMs?: number;
}

function backoffDelay(attempt: number, base = 250, max = 8000): number {
  return Math.min(base * 2 ** Math.max(0, attempt), max);
}

function wsUrl(serverUrl: string, token?: string): string {
  const base = serverUrl.replace(/\/+$/, "");
  const wsBase = base.replace(/^http:\/\//i, "ws://").replace(/^https:\/\//i, "wss://");
  const url = `${wsBase.replace(/\/ws$/, "")}/ws`;
  if (!token) return url;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}token=${encodeURIComponent(token)}`;
}

const ADMISSION_COMMANDS = new Set(["start_turn", "regenerate"]);
const INVALID_COMMAND_ERRORS = new Set([
  "invalid_command",
  "invalid_json",
  "unsupported_protocol_version",
  "unknown_message_type",
]);

export class TurnClient {
  private socket: WebSocket | null = null;
  private state: ConnectionState = "idle";
  private stopped = false;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private replayTimer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;

  private turnId: string | null = null;
  private lastSeq = 0;
  private buffered = new Map<number, StreamEvent>();
  private terminalObserved = false;
  private pending: ClientCommand[] = [];

  constructor(private readonly options: TurnClientOptions) {}

  get connectionState(): ConnectionState {
    return this.state;
  }

  get cursor(): { turnId: string | null; afterSeq: number } {
    return { turnId: this.turnId, afterSeq: this.lastSeq };
  }

  connect(): void {
    if (this.stopped) this.stopped = false;
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) return;
    this.clearReconnect();
    this.setState(this.turnId ? "recovering" : "connecting");

    let socket: WebSocket;
    try {
      socket = new WebSocket(wsUrl(this.options.serverUrl, this.options.token));
    } catch {
      this.options.onDiagnostic?.("socket factory failed; scheduling reconnect");
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;

    socket.onopen = () => this.handleOpen(socket);
    socket.onmessage = (event) => this.handleMessage(String(event.data ?? ""));
    socket.onclose = () => this.handleClose(socket);
    socket.onerror = () => {
      // RN/WebSocket doesn't give detail; onclose will drive the retry.
      this.options.onDiagnostic?.("socket error; awaiting close");
    };
  }

  stop(): void {
    this.stopped = true;
    this.clearReconnect();
    this.clearReplayProbe();
    const socket = this.socket;
    this.socket = null;
    if (socket && socket.readyState <= WebSocket.OPEN) {
      socket.close(1000, "client stopped");
    }
    this.pending = [];
    this.buffered.clear();
    this.setState("stopped");
  }

  manualRetry(): void {
    if (this.stopped) return;
    this.reconnectAttempt = 0;
    if (this.socket?.readyState === WebSocket.CONNECTING) return;
    this.socket?.close();
    this.socket = null;
    this.connect();
  }

  send(command: ClientCommand): void {
    this.pending.push(command);
    this.flushPending();
  }

  cancelCurrentTurn(): void {
    if (!this.turnId) return;
    // Local stop of rendering; server keeps its own state, DONE may still arrive.
    this.terminalObserved = true;
    this.clearReplayProbe();
    this.options.onEvent({ type: "done", seq: this.lastSeq, timestamp: Date.now(), turn_id: this.turnId } as StreamEvent);
    this.pending = this.pending.filter((c) => c.type !== "start_turn");
  }

  resetCursor(): void {
    this.turnId = null;
    this.lastSeq = 0;
    this.buffered.clear();
    this.terminalObserved = false;
  }

  private handleOpen(socket: WebSocket): void {
    if (socket !== this.socket || this.stopped) return;
    this.generation += 1;
    this.reconnectAttempt = 0;
    this.setState("connected");
    if (this.turnId && !this.terminalObserved) {
      this.sendNow(buildResumeTurn(this.turnId, this.lastSeq));
    }
    this.flushPending();
  }

  private handleMessage(raw: string): void {
    if (!this.socket || this.stopped) return;
    const parsed = parseTurnEvent(raw);
    if (!parsed.ok) {
      if (parsed.reason !== "heartbeat") this.options.onDiagnostic?.(parsed.diagnostic);
      return;
    }
    this.reconnectAttempt = 0;
    const event = parsed.value;

    if (event.type === "protocol_error") {
      const code = event.error_code ?? "";
      const ourAdmission = this.pending.findIndex(
        (c) => ADMISSION_COMMANDS.has(c.type) && INVALID_COMMAND_ERRORS.has(code),
      );
      if (ourAdmission >= 0) this.pending.splice(ourAdmission, 1);
      this.options.onEvent(event);
      return;
    }

    if (event.type !== "content" && event.type !== "done" && event.type !== "result") {
      // stage_start, thinking, sources, session_meta etc. are informational.
      this.options.onEvent(event);
      return;
    }

    this.acceptStreamEvent(event as StreamEvent);
  }

  private acceptStreamEvent(event: StreamEvent): void {
    const eventTurnId = event.turn_id?.trim() || null;
    if (eventTurnId && eventTurnId !== this.turnId) {
      this.clearReplayProbe();
      this.turnId = eventTurnId;
      this.lastSeq = 0;
      this.buffered.clear();
      this.terminalObserved = false;
    }

    const seq = event.seq ?? 0;
    if (seq <= this.lastSeq) return;
    const gap = seq - this.lastSeq;
    if (gap > 1) {
      if (gap <= (this.options.maxBufferedGap ?? 32)) {
        this.buffered.set(seq, event);
        this.scheduleReplayProbe(Math.min(250, this.options.replayProbeDelayMs ?? 5000));
      } else if (this.turnId) {
        this.options.onDiagnostic?.(`turn event gap exceeded buffer; after_seq=${this.lastSeq}`);
        this.requestReplay();
      }
      return;
    }

    this.emitInOrder(event);
    let next = this.buffered.get(this.lastSeq + 1);
    while (next) {
      this.buffered.delete(this.lastSeq + 1);
      this.emitInOrder(next);
      next = this.buffered.get(this.lastSeq + 1);
    }
  }

  private emitInOrder(event: StreamEvent): void {
    this.lastSeq = event.seq ?? this.lastSeq;
    if (event.type === "done") {
      this.terminalObserved = true;
      this.clearReplayProbe();
    }
    this.options.onEvent(event);
    if (event.type !== "done" && !this.terminalObserved) this.scheduleReplayProbe();
  }

  private handleClose(socket: WebSocket): void {
    if (socket !== this.socket) return;
    this.socket = null;
    this.clearReplayProbe();
    if (this.stopped) return;
    if (this.terminalObserved) {
      this.setState("idle");
      return;
    }
    this.setState(this.turnId ? "recovering" : "connecting");
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    const delay = backoffDelay(this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.clearReconnect();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private clearReconnect(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private flushPending(): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    for (const command of this.pending) {
      this.sendNow(command);
    }
    this.pending = [];
  }

  private sendNow(command: ClientCommand): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify(command));
  }

  private scheduleReplayProbe(delay = this.options.replayProbeDelayMs ?? 5000): void {
    if (!this.turnId || this.terminalObserved || this.stopped) return;
    this.clearReplayProbe();
    this.replayTimer = setTimeout(() => {
      this.replayTimer = null;
      this.requestReplay();
    }, delay);
  }

  private requestReplay(): void {
    if (!this.turnId || this.terminalObserved || this.stopped) return;
    this.sendNow(buildResumeTurn(this.turnId, this.lastSeq));
  }

  private clearReplayProbe(): void {
    if (this.replayTimer !== null) {
      clearTimeout(this.replayTimer);
      this.replayTimer = null;
    }
  }

  private setState(state: ConnectionState): void {
    if (this.state === state) return;
    this.state = state;
    this.options.onStateChange?.(state);
  }
}
