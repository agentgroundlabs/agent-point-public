import assert from "node:assert/strict";
import test from "node:test";
import { summarizePilot } from "../lib/character/pilot-metrics";
import { pilotClientEventSchema } from "../lib/character/schemas";

test("pilot event schema accepts only allowlisted non-text metadata", () => {
  const base = { eventId: crypto.randomUUID(), eventName: "preset_image_viewed", worldId: "cm12345678901234567890123", worldVersionId: "cm12345678901234567890124" };
  assert.equal(pilotClientEventSchema.safeParse({ ...base, metadata: { imageIndex: 3, source: "story" } }).success, true);
  assert.equal(pilotClientEventSchema.safeParse({ ...base, metadata: { content: "private message" } }).success, false);
  assert.equal(pilotClientEventSchema.safeParse({ ...base, eventName: "arbitrary_event", metadata: {} }).success, false);
  assert.equal(pilotClientEventSchema.safeParse({ ...base, eventName: "character_reply_reacted", metadata: { replyMode: "everyday", reaction: "like" } }).success, true);
});

test("pilot summary calculates retention and price signals without message content", () => {
  const events = [
    { eventName: "character_chat_started", userId: "u1", sourceEndpointId: "room", metadata: {} },
    { eventName: "character_chat_started", userId: "u2", sourceEndpointId: "room", metadata: {} },
    { eventName: "first_reply", userId: "u1", sourceEndpointId: "room", metadata: {} },
    { eventName: "conversation_milestone", userId: "u1", sourceEndpointId: "room", metadata: { turnCount: 5 } },
    { eventName: "pricing_intent_selected", userId: "u1", sourceEndpointId: "room", metadata: { option: "monthly_4900" } },
    { eventName: "episode_zero_completed", userId: "u1", sourceEndpointId: "room", metadata: {} },
    { eventName: "character_reply_reacted", userId: "u1", sourceEndpointId: "room", metadata: { replyMode: "everyday", reaction: "like" } },
  ];
  const result = summarizePilot(events);
  assert.equal(result.activationToFirstReplyPct, 50);
  assert.deepEqual(result.turnMilestones[5], { users: 1, pctOfStarted: 50 });
  assert.equal(result.pricingIntent.monthly_4900, 1);
  assert.equal(result.episodeZeroCompletions, 1);
  assert.equal(result.replyReactions["everyday:like"], 1);
});
