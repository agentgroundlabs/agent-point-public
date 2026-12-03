import assert from "node:assert/strict";
import test from "node:test";
import { buildCharacterSystemPrompt } from "../lib/character/chat";
import { isExplicitSceneImageRequest } from "../lib/character/image-intent";
import { characterReplySchema } from "../lib/character/schemas";

test("character replies have varied conversational rhythm and two ongoing reply hints", () => {
  const prompt = buildCharacterSystemPrompt({
    premise: "호텔 302호에서 비밀을 확인한다.",
    conflict: "서로를 믿을지 결정해야 한다.",
    playerRole: "투숙객",
    characterName: "해인",
    characterProfile: { voice: "짧고 자신감 있는 말투" },
    summary: "처음 만났다.",
    relationship: { trust: 1, tension: 1 },
    preferences: { romance: "balanced" },
  });
  assert.match(prompt, /눈앞의 사람에게 직접 답하듯 대화/);
  assert.match(prompt, /관찰 → 순간 감정 → 원하는 것 → 실제 답장/);
  assert.match(prompt, /자유 입력을 대신하는 선택지가 아니라.*이어 말할/);
  assert.match(prompt, /메신저 대화처럼 호흡을 바꾼다/);
  assert.match(prompt, /첫 줄에.*핵심 반응이나 답/);
  assert.match(prompt, /이모지와 이모티콘.*0~2개/);
  assert.match(prompt, /매 답장마다.*힌트 2개/);
  assert.match(prompt, /문학적인 여운.*생활 속 감각/);
  assert.match(prompt, /누적 기억/);
  assert.match(prompt, /장소, 시간, 인물 관계/);
  assert.match(prompt, /정해진 시나리오를 수행하는 NPC가 아니라/);
  assert.match(prompt, /'뭐 해\?'/);

  assert.equal(characterReplySchema.safeParse({
    reply: "늦었네. 그래도 와 줘서 다행이야.",
    replyMode: "everyday",
    replySuggestions: ["왜 기다렸어?", "나도 만나서 반가워"],
    sceneCompleted: false,
    summary: "해인이 사용자를 기다렸다고 말했다.",
    relationshipState: { trust: 1, tension: 2, openThreads: ["기다린 이유"] },
  }).success, true);
  assert.equal(characterReplySchema.safeParse({
    reply: "말해 봐.",
    replyMode: "tease",
    replySuggestions: ["첫 번째", "두 번째", "세 번째"],
    sceneCompleted: false,
    summary: "대화 중이다.",
    relationshipState: { trust: 0, tension: 0, openThreads: [] },
  }).success, false);
  assert.equal(characterReplySchema.safeParse({
    reply: "가".repeat(351),
    replyMode: "story_reveal",
    replySuggestions: [],
    sceneCompleted: false,
    summary: "대화 중이다.",
    relationshipState: { trust: 0, tension: 0, openThreads: [] },
  }).success, false);
});

test("reply hints survive reload, prefer the latest turn and fill legacy gaps", async () => {
  const { replyHints } = await import("../lib/character/reply-suggestions");
  assert.deepEqual(replyHints([], ["안녕", "무슨 일이야?"]), ["안녕", "무슨 일이야?"]);
  const messages = [{ role: "assistant", replySuggestions: ["old", "old2"] }, { role: "user" }, { role: "assistant", replySuggestions: ["네 차도 식었어?", "따뜻한 차 한 잔 어때?"] }];
  assert.deepEqual(replyHints(messages), messages.at(-1)!.replySuggestions);
  assert.equal(replyHints([{ role: "user" }, { role: "assistant", replySuggestions: [], replyMode: "flirt" }]).length, 2);
  assert.equal(new Set(replyHints([{ role: "assistant", replySuggestions: ["안녕", "안녕"] }])).size, 2);
  assert.equal(characterReplySchema.safeParse({ reply: "안녕", replyMode: "everyday", replySuggestions: [], sceneCompleted: false, summary: "첫 만남", relationshipState: { trust: 0, tension: 0, openThreads: [] } }).success, false);
});

test("support characters listen first and never encourage dependency", () => {
  const prompt = buildCharacterSystemPrompt({
    premise: "달빛 편의점에서 힘든 하루를 이야기한다.",
    conflict: "어디서부터 말할지 모르고 있다.",
    playerRole: "손님",
    characterName: "루나",
    characterProfile: { voice: "따뜻하고 짧은 말투", supportStyle: "emotional_listening" },
    summary: "처음 만났다.",
    relationship: { trust: 0, tension: 0 },
    preferences: {},
  });
  assert.match(prompt, /먼저 사용자의 감정을 짧게 받아준다/);
  assert.match(prompt, /치료사나 전문가를 사칭하지 않는다/);
  assert.match(prompt, /의존을 유도하지 않는다/);
  assert.match(prompt, /지역 응급 서비스/);
});

test("only an explicit photo phrase triggers an in-chat image", () => {
  assert.equal(isExplicitSceneImageRequest("지금 모습 사진으로 보여줘"), true);
  assert.equal(isExplicitSceneImageRequest("셀카 한 장 보내 줄래?"), true);
  assert.equal(isExplicitSceneImageRequest("사진 같은 기억이 떠올랐어"), false);
  assert.equal(isExplicitSceneImageRequest("문 앞에 누가 있어?"), false);
});

test("reply layout preserves model wording while splitting complete explanatory sentences", async () => {
  const { formatCharacterReply } = await import("../lib/character/reply-layout");
  const source = "네 열쇠를 돌려주려고 기다렸어. 방에 들어가지는 않을게. 복도에서 이야기하자.";
  const formatted = formatCharacterReply(source);
  assert.equal(formatted.split("\n").length, 3);
  assert.equal(formatted.replaceAll("\n", " "), source);
  assert.equal(formatCharacterReply("안녕 😊"), "안녕 😊");
});
