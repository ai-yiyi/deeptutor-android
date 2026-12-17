/**
 * Protocol smoke tests. Run with: npx tsx src/protocol/parse.test.ts
 * (tsx is fetched on demand; no persistent dev dependency needed.)
 */
import assert from "node:assert/strict";
import { buildStartTurn, buildResumeTurn, buildCancelTurn, buildPing } from "./commands.ts";
import { parseTurnEvent } from "./parse.ts";
import { PROTOCOL_VERSION } from "./types.ts";

function run() {
  // --- command builders ---
  const start = buildStartTurn({ content: "你好", capability: "chat" });
  assert.equal(start.type, "start_turn");
  assert.equal(start.protocol_version, PROTOCOL_VERSION);
  assert.equal(start.content, "你好");
  assert.equal(start.capability, "chat");
  assert.equal(start.session_id, null);
  assert.equal(start.persist_user_message, true);

  const resume = buildResumeTurn("turn_1", 5);
  assert.deepEqual(
    { type: resume.type, turn_id: resume.turn_id, seq: resume.seq },
    { type: "resume_from", turn_id: "turn_1", seq: 5 },
  );

  const cancel = buildCancelTurn("turn_1");
  assert.equal(cancel.type, "cancel_turn");
  assert.match(cancel.command_id, /^[0-9a-f-]{36}$/);

  assert.equal(buildPing().type, "ping");

  // --- event parsing ---
  const heartbeat = parseTurnEvent("heartbeat");
  assert.equal(heartbeat.ok, false);
  if (!heartbeat.ok) assert.equal(heartbeat.reason, "heartbeat");

  const badVersion = parseTurnEvent(JSON.stringify({ type: "content", protocol_version: "1.0" }));
  assert.equal(badVersion.ok, false);

  const contentFrame = JSON.stringify({
    type: "content",
    protocol_version: "2.0",
    turn_id: "turn_1",
    seq: 3,
    timestamp: 1700000000,
    content: "你好",
  });
  const parsed = parseTurnEvent(contentFrame);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.value.type, "content");
    assert.equal((parsed.value as { content?: string }).content, "你好");
  }

  const ack = parseTurnEvent(
    JSON.stringify({
      type: "command_ack",
      protocol_version: "2.0",
      command_id: "c1",
      command_type: "cancel_turn",
      accepted: true,
    }),
  );
  assert.equal(ack.ok, true);

  const err = parseTurnEvent(
    JSON.stringify({
      type: "protocol_error",
      protocol_version: "2.0",
      error_code: "no_llm_access",
      message: "no model",
      retryable: false,
    }),
  );
  assert.equal(err.ok, true);

  console.log("protocol smoke tests: PASS");
}

run();
