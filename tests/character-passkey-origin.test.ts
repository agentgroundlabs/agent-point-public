import assert from "node:assert/strict";
import test from "node:test";
import { characterPasskeyOrigin } from "../lib/character/passkey-origin";

test("production passkeys use configured public origin behind an internal reverse proxy", () => {
  assert.deepEqual(
    characterPasskeyOrigin(new URL("http://localhost:3000/api/character/passkeys"), "https://point-web-production-1b11.up.railway.app"),
    { origin: "https://point-web-production-1b11.up.railway.app", rpId: "point-web-production-1b11.up.railway.app" },
  );
});

test("local passkeys keep the request origin when no public origin is configured", () => {
  assert.deepEqual(characterPasskeyOrigin(new URL("http://localhost:3100/api/character/passkeys"), ""), {
    origin: "http://localhost:3100", rpId: "localhost",
  });
});

test("an invalid configured public origin fails closed", () => {
  assert.throws(() => characterPasskeyOrigin(new URL("http://localhost:3000"), "http://point-web.example"));
  assert.throws(() => characterPasskeyOrigin(new URL("http://localhost:3000"), "https://point-web.example/other"));
});
