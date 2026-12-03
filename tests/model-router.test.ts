import assert from "node:assert/strict";
import test from "node:test";
import {
  getPointModelRoute,
  isRetryableModelError,
  runWithModelFallback,
} from "../lib/model-router";

test("model route uses a small primary/fallback configuration", () => {
  assert.deepEqual(getPointModelRoute({}), {
    primary: "gpt-5.6-terra",
    fallback: "gpt-5.6-luna",
  });
  assert.deepEqual(
    getPointModelRoute({
      POINT_AI_MODEL: "primary-model",
      POINT_AI_FALLBACK_MODEL: "fallback-model",
    }),
    { primary: "primary-model", fallback: "fallback-model" },
  );
  assert.deepEqual(
    getPointModelRoute({
      POINT_AI_MODEL: "same-model",
      POINT_AI_FALLBACK_MODEL: "same-model",
    }),
    { primary: "same-model", fallback: undefined },
  );
});

test("successful primary calls never touch fallback", async () => {
  const calls: string[] = [];
  const result = await runWithModelFallback(
    { primary: "primary", fallback: "fallback" },
    async (model) => {
      calls.push(model);
      return "ok";
    },
  );
  assert.deepEqual(calls, ["primary"]);
  assert.deepEqual(result, {
    value: "ok",
    model: "primary",
    fallbackUsed: false,
  });
});

test("rate limits and transient provider failures use fallback once", async () => {
  const calls: string[] = [];
  const result = await runWithModelFallback(
    { primary: "primary", fallback: "fallback" },
    async (model) => {
      calls.push(model);
      if (model === "primary") throw Object.assign(new Error("rate limit"), { status: 429 });
      return "recovered";
    },
  );
  assert.deepEqual(calls, ["primary", "fallback"]);
  assert.deepEqual(result, {
    value: "recovered",
    model: "fallback",
    fallbackUsed: true,
  });
  assert.equal(isRetryableModelError(Object.assign(new Error(), { status: 503 })), true);
});

test("OpenAI connection timeouts use fallback once", async () => {
  const calls: string[] = [];
  const timeout = Object.assign(new Error("request timed out"), {
    name: "APIConnectionTimeoutError",
  });
  const result = await runWithModelFallback(
    { primary: "primary", fallback: "fallback" },
    async (model) => {
      calls.push(model);
      if (model === "primary") throw timeout;
      return "ok";
    },
  );
  assert.deepEqual(calls, ["primary", "fallback"]);
  assert.equal(result.model, "fallback");
  assert.equal(result.fallbackUsed, true);
});

test("invalid requests and authentication failures do not fallback", async () => {
  for (const status of [400, 401, 403]) {
    const calls: string[] = [];
    await assert.rejects(
      runWithModelFallback(
        { primary: "primary", fallback: "fallback" },
        async (model) => {
          calls.push(model);
          throw Object.assign(new Error("permanent failure"), { status });
        },
      ),
      (error: unknown) => error instanceof Error && (error as Error & { status: number }).status === status,
    );
    assert.deepEqual(calls, ["primary"]);
  }
});
