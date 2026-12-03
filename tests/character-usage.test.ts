import assert from "node:assert/strict";
import test from "node:test";
import { estimateTextCostMicros } from "../lib/character/usage";

test("character text costs follow the selected GPT-6 model", () => {
  assert.equal(estimateTextCostMicros("gpt-6-luna", 1_000_000, 1_000_000), 600_000n);
  assert.equal(estimateTextCostMicros("gpt-6.1-sol", 1_000_000, 1_000_000), 12_000_000n);
});

test("cached input uses each model's discounted rate", () => {
  assert.equal(estimateTextCostMicros("gpt-6-luna", 1_000_000, 0, 1_000_000), 10_000n);
  assert.equal(estimateTextCostMicros("gpt-6.1-sol", 1_000_000, 0, 1_000_000), 100_000n);
});
