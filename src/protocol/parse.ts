/** Turn event parser — mirrors web/contracts/parse/turn-event.ts, trimmed for RN. */
import { STREAM_EVENT_TYPES } from "./types.ts";
import type { ProtocolErrorEvent, ServerEvent, ParseResult } from "./types.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function newCommandId(): string {
  const template = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx";
  return template.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function parseTurnEvent(raw: string): ParseResult {
  if (!raw.trim() || raw.trim() === "heartbeat") {
    return { ok: false, reason: "heartbeat", diagnostic: "heartbeat frame" };
  }

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "invalid", diagnostic: "invalid JSON frame" };
  }
  if (!isRecord(value)) {
    return { ok: false, reason: "invalid", diagnostic: "event is not an object" };
  }

  const event = value;
  if (event.type === "ping" || event.type === "heartbeat") {
    return { ok: false, reason: "heartbeat", diagnostic: "heartbeat frame" };
  }
  if (typeof event.type !== "string") {
    return { ok: false, reason: "invalid", diagnostic: "missing event type" };
  }
  if (event.protocol_version !== "2.0") {
    return { ok: false, reason: "unsupported", diagnostic: "unsupported protocol version" };
  }

  if (event.type === "pong") {
    return { ok: true, value: { type: "pong" } as unknown as ServerEvent };
  }

  if (event.type === "command_ack") {
    const valid =
      typeof event.command_id === "string" &&
      typeof event.accepted === "boolean" &&
      typeof event.command_type === "string";
    if (!valid) {
      return { ok: false, reason: "invalid", diagnostic: "invalid command ack" };
    }
    return { ok: true, value: event as unknown as ServerEvent };
  }

  if (event.type === "protocol_error") {
    const err = event as unknown as ProtocolErrorEvent;
    if (
      typeof err.error_code !== "string" ||
      typeof err.message !== "string" ||
      typeof err.retryable !== "boolean"
    ) {
      return { ok: false, reason: "invalid", diagnostic: "invalid protocol error" };
    }
    return { ok: true, value: err as unknown as ServerEvent };
  }

  if (event.type === "active_turn_info") {
    return { ok: true, value: event as unknown as ServerEvent };
  }

  if (!STREAM_EVENT_TYPES.has(event.type)) {
    return { ok: false, reason: "unsupported", diagnostic: "unknown event type" };
  }

  // Stream envelope validation
  const valid =
    typeof event.turn_id === "string" &&
    event.turn_id.length > 0 &&
    Number.isInteger(event.seq) &&
    Number(event.seq) >= 0 &&
    typeof event.timestamp === "number" &&
    Number.isFinite(event.timestamp) &&
    (event.content === undefined || typeof event.content === "string") &&
    (event.metadata === undefined || isRecord(event.metadata));

  if (!valid) {
    return { ok: false, reason: "invalid", diagnostic: "invalid stream envelope" };
  }

  return {
    ok: true,
    value: {
      ...event,
      content: event.content ?? "",
      metadata: event.metadata ?? {},
      protocol_version: "2.0",
    } as unknown as ServerEvent,
  };
}
