/** DeepTutor turn protocol v2.0 — ported from web/contracts/generated/turn-protocol.ts */

export const PROTOCOL_VERSION = "2.0" as const;

export type StreamEventType =
  | "stage_start"
  | "stage_end"
  | "thinking"
  | "observation"
  | "content"
  | "tool_call"
  | "tool_result"
  | "progress"
  | "sources"
  | "result"
  | "error"
  | "session"
  | "session_meta"
  | "wait_for_input"
  | "done";

export const STREAM_EVENT_TYPES: ReadonlySet<string> = new Set<StreamEventType>([
  "stage_start",
  "stage_end",
  "thinking",
  "observation",
  "content",
  "tool_call",
  "tool_result",
  "progress",
  "sources",
  "result",
  "error",
  "session",
  "session_meta",
  "wait_for_input",
  "done",
]);

export interface StartTurnInput {
  content: string;
  capability?: string;
  sessionId?: string | null;
  language?: string | null;
  replyLanguageOverride?: string | null;
  config?: Record<string, unknown>;
  persistUserMessage?: boolean;
}

export interface StartTurnCommand {
  type: "start_turn";
  protocol_version: typeof PROTOCOL_VERSION;
  content: string;
  capability: string;
  session_id: string | null;
  language: string | null;
  reply_language_override?: string | null;
  config: Record<string, unknown>;
  persist_user_message: boolean;
}

export interface ResumeFromCommand {
  type: "resume_from";
  turn_id: string;
  seq: number;
  protocol_version: typeof PROTOCOL_VERSION;
}

export interface CancelTurnCommand {
  type: "cancel_turn";
  turn_id: string;
  command_id: string;
  protocol_version: typeof PROTOCOL_VERSION;
}

export interface PingCommand {
  type: "ping";
  protocol_version: typeof PROTOCOL_VERSION;
}

export type ClientCommand =
  | StartTurnCommand
  | ResumeFromCommand
  | CancelTurnCommand
  | PingCommand;

export interface StreamEvent {
  type: StreamEventType;
  protocol_version?: string;
  seq?: number;
  turn_id?: string;
  session_id?: string;
  timestamp?: number;
  content?: string;
  stage?: string;
  source?: string;
  metadata?: Record<string, unknown>;
}

export interface CommandAckEvent {
  type: "command_ack";
  command_id: string;
  command_type: string;
  accepted: boolean;
  error_code?: string;
  message?: string;
  turn_id?: string;
  protocol_version?: string;
}

export interface ProtocolErrorEvent {
  type: "protocol_error";
  error_code: string;
  message: string;
  retryable?: boolean;
  turn_id?: string;
  session_id?: string;
  protocol_version?: string;
}

export interface ActiveTurnInfoEvent {
  type: "active_turn_info";
  status?: string;
  turn_id?: string;
  protocol_version?: string;
}

export type ServerEvent =
  | StreamEvent
  | CommandAckEvent
  | ProtocolErrorEvent
  | ActiveTurnInfoEvent;

export type ConnectionState =
  | "idle"
  | "connecting"
  | "connected"
  | "recovering"
  | "stopped";

export type ParseResult =
  | { ok: true; value: ServerEvent }
  | { ok: false; reason: "heartbeat" | "invalid" | "unsupported"; diagnostic: string };
