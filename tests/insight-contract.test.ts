import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getAgeBand, recommendCharacter } from "../lib/characters";
import { eventPayloadSchema } from "../lib/event-schema";
import {
  compatibilityRequestSchema,
  compatibilityResultSchema,
  fortuneRequestSchema,
  fortuneResultSchema,
} from "../lib/insight-schemas";

const person = {
  nickname: "테스터",
  birthDate: "1994-05-17",
  birthTime: "08:30",
  gender: "woman" as const,
};

test("request contracts accept time or unknown and reject malformed inputs", () => {
  assert.equal(
    fortuneRequestSchema.safeParse({ publicId: "ep_Abcd1234xy", person, workStatus: "job_seeking" }).success,
    true,
  );
  assert.equal(
    compatibilityRequestSchema.safeParse({
      publicId: "ep_Abcd1234xy",
      personA: person,
      personB: { ...person, birthTime: "unknown" },
    }).success,
    true,
  );
  assert.equal(
    fortuneRequestSchema.safeParse({
      publicId: "room-302",
      person: { ...person, birthTime: "25:00" },
    }).success,
    false,
  );
  assert.equal(
    fortuneRequestSchema.safeParse({
      publicId: "ep_Abcd1234xy",
      person: { ...person, birthDate: "2026-02-30" },
    }).success,
    false,
  );
  assert.equal(
    fortuneRequestSchema.safeParse({ publicId: "ep_Abcd1234xy", person, privacyConsent: true }).success,
    false,
  );
  assert.equal(
    fortuneRequestSchema.safeParse({ publicId: "ep_Abcd1234xy", person, workStatus: "retired" }).success,
    false,
  );
  assert.equal(
    fortuneRequestSchema.safeParse({
      publicId: "ep_Abcd1234xy",
      person: { ...person, birthDate: "2015-01-01" },
    }).success,
    false,
  );
});

test("analytics metadata is restricted to non-personal allowlisted values", () => {
  const common = {
    endpointId: "cmujdx11o0006s0fr19ud4sws",
    sessionId: "2e36da80-0d9c-4cb5-9e3f-834b2ac1f001",
  };
  assert.equal(eventPayloadSchema.safeParse({ ...common, eventName: "mood_checked", metadata: { mood: "calm" } }).success, true);
  assert.equal(eventPayloadSchema.safeParse({ ...common, eventName: "mood_checked", metadata: { mood: "calm", nickname: "private" } }).success, false);
  assert.equal(eventPayloadSchema.safeParse({ ...common, eventName: "room_feedback_submitted", metadata: { rating: 5, topic: "cleanliness" } }).success, false);
  assert.equal(eventPayloadSchema.safeParse({ ...common, eventName: "mini_game_completed", metadata: { score: 5 } }).success, false);
});

test("structured Fortune output enforces scores and three ordered periods", () => {
  const valid = {
    dateLabel: "2026년 10월 4일 · KST",
    archetype: "새벽을 여는 달",
    headline: "천천히 선명해지는 하루",
    summary: "오전의 여백이 오후의 집중력을 만듭니다.",
    overallScore: 78,
    love: { score: 75, text: "먼저 안부를 건네 보세요." },
    study: { score: 81, text: "오답 세 개를 다시 보세요." },
    work: { score: 84, text: "작은 일부터 마무리하세요." },
    money: { score: 62, text: "충동 결제 전에 한 번 멈추세요." },
    social: { score: 74, text: "먼저 질문해 보세요." },
    energy: { score: 71, text: "짧은 산책이 리듬을 살립니다." },
    currentPeriod: "afternoon" as const,
    currentGuide: "오후에는 기록으로 확인하세요.",
    timeFlow: [
      { period: "morning", text: "준비에 시간을 주세요." },
      { period: "afternoon", text: "집중이 올라옵니다." },
      { period: "evening", text: "조용히 정리하세요." },
    ],
    lucky: { color: "라일락", keyword: "정리", action: "책상 한 칸 비우기" },
    avoid: "일정을 무리하게 늘리는 것",
    todayAction: "미뤄둔 답장 하나 보내기",
  };
  assert.deepEqual(fortuneResultSchema.parse(valid), valid);
  assert.equal(
    fortuneResultSchema.safeParse({ ...valid, overallScore: 101 }).success,
    false,
  );
});

test("structured Compatibility output enforces 3 strengths and 2 frictions", () => {
  const valid = {
    dateLabel: "2026년 10월 4일 · KST",
    archetype: "나란히 도는 두 별",
    headline: "다른 속도가 만드는 좋은 균형",
    score: 82,
    summary: "서로의 빈칸을 자연스럽게 채우는 조합입니다.",
    attraction: { score: 86, text: "서로 다른 시선이 호기심을 만듭니다." },
    communication: { score: 79, text: "결론 전에 이유를 나누면 좋아요." },
    rhythm: { score: 72, text: "휴식 속도를 미리 맞춰 보세요." },
    trust: { score: 85, text: "작은 약속을 잘 지키는 편입니다." },
    today: { score: 77, text: "오늘은 작은 계획을 함께 실행해보세요." },
    whyAttracted: "내게 없는 차분함과 추진력을 서로 발견합니다.",
    relationshipStyles: { personA: "표현을 중요하게 여겨요.", personB: "안정적인 약속을 중요하게 여겨요." },
    strengths: ["대화의 온도", "역할의 균형", "새로운 경험"],
    frictions: ["결정 속도", "혼자 있는 시간"],
    conversationTip: "원하는 결론보다 지금의 기분을 먼저 말해 보세요.",
    repairTip: "잠시 쉬고 사실과 감정을 나눠 말해보세요.",
    dateIdea: "처음 가는 골목을 함께 걸어보세요.",
    todayTogether: "가보지 않은 골목을 산책해 보세요.",
    oneLine: "같아지기보다 나란히 갈 때 빛나는 사이",
  };
  assert.deepEqual(compatibilityResultSchema.parse(valid), valid);
  assert.equal(
    compatibilityResultSchema.safeParse({ ...valid, strengths: ["하나"] }).success,
    false,
  );
});

test("character recommendation uses coarse age/archetype/capability only", () => {
  assert.equal(getAgeBand("1996-03-20", new Date("2026-09-27")), "30s");
  assert.equal(
    recommendCharacter({ ageBand: "30s", archetype: "고요한 달빛", selectedCapability: "daily_fortune" }).key,
    "luna",
  );
  assert.equal(
    recommendCharacter({ ageBand: "20s", archetype: "타오르는 태양", selectedCapability: "couple_match" }).key,
    "leo",
  );
});

test("database and analytics contracts contain no personal birth/result fields", async () => {
  const schema = await readFile(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
  const eventRoute = await readFile(new URL("../app/api/events/route.ts", import.meta.url), "utf8");
  const forbidden = ["birthDate", "birthTime", "gender", "nickname", "aiResult", "promptContents"];
  for (const field of forbidden) {
    assert.equal(schema.includes(field), false, `${field} must not exist in Prisma schema`);
    assert.equal(eventRoute.includes(field), false, `${field} must not enter analytics route`);
  }
  assert.equal(eventRoute.includes("eventPayloadSchema"), true, "analytics payloads must use the strict allowlist schema");
});
