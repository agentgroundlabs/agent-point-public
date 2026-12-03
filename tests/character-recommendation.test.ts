import assert from "node:assert/strict";
import test from "node:test";
import { buildCharacterSignalScores, rankCharacterRecommendations } from "../lib/character/recommendation";

const items = [
  { worldVersionId: "fast-tension", tags: { pace: "fast", emotion: "tension", relationship: "contract" } },
  { worldVersionId: "slow-curiosity", tags: { pace: "slow", emotion: "curiosity", relationship: "stranger" } },
];

test("explicit preferences outrank inferred behavior and remain deterministic", () => {
  const ranked = rankCharacterRecommendations({
    items,
    preferences: { pace: "slow", mood: "calm", romance: "low" },
    personalScores: new Map([["fast-tension", 4]]),
    stableTieBreaker: () => 0,
  });
  assert.equal(ranked[0].worldVersionId, "slow-curiosity");
  assert.equal(ranked[0].recommendationReason, "직접 고른 취향과 잘 맞아요");
});

test("behavior scores favor completed scenes without letting turn count grow unbounded", () => {
  const events = [
    ...Array.from({ length: 30 }, () => ({ worldVersionId: "fast-tension", eventName: "turn_completed" })),
    { worldVersionId: "slow-curiosity", eventName: "scene_completed" },
    { worldVersionId: "slow-curiosity", eventName: "character_return_after_checkout" },
  ];
  const scores = buildCharacterSignalScores(events);
  assert.equal(scores.get("fast-tension"), 6);
  assert.equal(scores.get("slow-curiosity"), 12);
});

test("hidden and reported content is suppressed", () => {
  const scores = buildCharacterSignalScores([
    { worldVersionId: "fast-tension", eventName: "content_hidden" },
    { worldVersionId: "fast-tension", eventName: "content_reported" },
  ]);
  assert.equal(scores.get("fast-tension"), -20);
});

test("helpful character worlds lead first exposure without overriding explicit taste", () => {
  const editorialItems: Array<{ worldVersionId: string; tags: Record<string, string> }> = [
    { worldVersionId: "standard", tags: { pace: "fast", emotion: "curiosity", relationship: "stranger" } },
    { worldVersionId: "drama", tags: { pace: "fast", emotion: "tension", relationship: "ex_partner", editorial: "flagship_high_drama" } },
    { worldVersionId: "comfort", tags: { pace: "slow", emotion: "calm", relationship: "listener", purpose: "comfort" } },
  ];
  const anonymous = rankCharacterRecommendations({
    items: editorialItems,
    stableTieBreaker: () => 0,
  });
  assert.equal(anonymous[0].worldVersionId, "comfort");
  assert.equal(anonymous[0].recommendationReason, "지금 먼저 볼 이야기");

  const explicit = rankCharacterRecommendations({
    items: editorialItems,
    preferences: { mood: "calm", romance: "low" },
    stableTieBreaker: () => 0,
  });
  assert.equal(explicit[0].worldVersionId, "standard");
});
