import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { generateCompatibility, generateFortune } from "../lib/insights";
import type { PersonInput } from "../lib/insight-schemas";

const a: PersonInput = { nickname: "", birthDate: "1992-01-14", birthTime: "06:40", gender: "woman" };
const b: PersonInput = { nickname: "", birthDate: "1987-11-03", birthTime: "unknown", gender: "man" };

test("fortune and compatibility execution paths contain no model or network client", async () => {
  const source = await readFile(new URL("../lib/insights.ts", import.meta.url), "utf8");
  for (const forbidden of ["OpenAI", "fetch(", "responses.", "model-router", "insight-narrative"]) {
    assert.equal(source.includes(forbidden), false, `unexpected paid/model path: ${forbidden}`);
  }

  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "must-not-be-used";
  try {
    const [fortune, compatibility] = await Promise.all([
      generateFortune(a),
      generateCompatibility(a, b),
    ]);
    assert.equal(typeof fortune.study.score, "number");
    assert.equal(typeof fortune.social.score, "number");
    assert.equal(typeof compatibility.today.score, "number");
  } finally {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  }
});
