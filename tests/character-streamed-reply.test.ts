import assert from "node:assert/strict";
import test from "node:test";
import { partialCharacterReply } from "../lib/character/streamed-reply";

test("structured response exposes only complete reply characters while streaming", () => {
  assert.equal(partialCharacterReply('{"reply":"안녕'), "안녕");
  assert.equal(partialCharacterReply('{"reply":"첫 줄\\n둘째 줄"'), "첫 줄\n둘째 줄");
  assert.equal(partialCharacterReply('{"reply":"하트 \\u2764'), "하트 ❤");
  assert.equal(partialCharacterReply('{"reply":"하트 \\u27'), "하트 ");
  assert.equal(partialCharacterReply('{"summary":"비공개","reply":"좋아"}'), "좋아");
});
