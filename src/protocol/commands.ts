/** Command builders — mirrors web/contracts/parse/turn-command.ts */
import { PROTOCOL_VERSION } from "./types.ts";
import type {
  CancelTurnCommand,
  ClientCommand,
  PingCommand,
  ResumeFromCommand,
  StartTurnCommand,
  StartTurnInput,
} from "./types.ts";
import { newCommandId } from "./parse.ts";

export function buildStartTurn(input: StartTurnInput): StartTurnCommand {
  return {
    type: "start_turn",
    protocol_version: PROTOCOL_VERSION,
    content: input.content,
    capability: input.capability ?? "chat",
    session_id: input.sessionId ?? null,
    language: input.language ?? null,
    ...(input.replyLanguageOverride !== undefined
      ? { reply_language_override: input.replyLanguageOverride }
      : {}),
    config: input.config ?? {},
    persist_user_message: input.persistUserMessage ?? true,
  };
}

export function buildResumeTurn(turnId: string, afterSeq: number): ResumeFromCommand {
  return {
    type: "resume_from",
    turn_id: turnId,
    seq: afterSeq,
    protocol_version: PROTOCOL_VERSION,
  };
}

export function buildCancelTurn(turnId: string): CancelTurnCommand {
  return {
    type: "cancel_turn",
    turn_id: turnId,
    command_id: newCommandId(),
    protocol_version: PROTOCOL_VERSION,
  };
}

export function buildPing(): PingCommand {
  return { type: "ping", protocol_version: PROTOCOL_VERSION };
}

export function serializeCommand(command: ClientCommand): string {
  return JSON.stringify(command);
}
