import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateSajuChart,
  generateDeterministicCompatibility,
  generateDeterministicFortune,
} from "../lib/saju-engine";
import { generateCompatibility, generateFortune } from "../lib/insights";
import type { PersonInput } from "../lib/insight-schemas";

const people: PersonInput[] = [
  { nickname: "", birthDate: "1986-05-29", birthTime: "00:00", gender: "woman" },
  { nickname: "", birthDate: "1990-01-01", birthTime: "12:00", gender: "man" },
  { nickname: "", birthDate: "1995-07-14", birthTime: "unknown", gender: "woman" },
  { nickname: "", birthDate: "2001-11-03", birthTime: "18:40", gender: "man" },
  { nickname: "", birthDate: "1982-02-18", birthTime: "06:20", gender: "woman" },
];

test("documented solar fixture produces the expected four pillars", () => {
  const chart = calculateSajuChart(people[0]);
  assert.deepEqual(chart.pillars, {
    year: { gan: "丙", zhi: "寅" },
    month: { gan: "癸", zhi: "巳" },
    day: { gan: "癸", zhi: "酉" },
    time: { gan: "壬", zhi: "子" },
  });
  assert.equal(chart.dayMaster.element, "water");
});

test("unknown birth time omits the time pillar instead of inventing one", () => {
  const chart = calculateSajuChart(people[2]);
  assert.equal(chart.pillars.time, null);
  assert.equal(chart.birthTimeKnown, false);
  assert.equal(Object.values(chart.elements).reduce((sum, value) => sum + value, 0), 6);
});

test("fortune is deterministic for the same person and Korea date", () => {
  const date = new Date("2026-09-27T03:00:00Z");
  assert.deepEqual(
    generateDeterministicFortune(people[0], date),
    generateDeterministicFortune(people[0], date),
  );
});

test("fortune follows the Korea date boundary without exposing timezone jargon", () => {
  const beforeKoreaMidnight = generateDeterministicFortune(people[0], new Date("2026-09-27T14:59:00Z"));
  const afterKoreaMidnight = generateDeterministicFortune(people[0], new Date("2026-09-27T15:01:00Z"));
  assert.equal(beforeKoreaMidnight.dateLabel, "2026년 9월 27일");
  assert.equal(afterKoreaMidnight.dateLabel, "2026년 9월 28일");
  assert.equal(afterKoreaMidnight.currentGuide.includes("KST"), false);
  assert.equal(afterKoreaMidnight.currentPeriod, "morning");
});

test("consumer copy avoids technical Four Pillars terms", () => {
  const fortune = generateDeterministicFortune(people[0], new Date("2026-09-27T03:00:00Z"));
  const compatibility = generateDeterministicCompatibility(people[0], people[1], new Date("2026-09-27T03:00:00Z"));
  const copy = JSON.stringify([fortune, compatibility]);
  for (const jargon of ["KST", "일주", "시주", "삼주", "원국", "일진", "일간", "일지", "월지", "오행"]) {
    assert.equal(copy.includes(jargon), false, `unexpected jargon: ${jargon}`);
  }
});

test("fortune copy uses distinct tones and intuitive labels", () => {
  const now = new Date("2026-09-27T03:00:00Z");
  const employed = generateDeterministicFortune(people[0], now, "employed");
  const seeking = generateDeterministicFortune(people[0], now, "job_seeking");
  assert.match(employed.love.text, /마음|설렘|다정|보고 싶은/);
  assert.match(employed.study.text, /세요|금지/);
  assert.match(employed.money.text, /결제|금액|한도|통장|구독|지출|수수료|총액/);
  assert.notEqual(employed.work.text, seeking.work.text);
  assert.match(seeking.work.text, /이력서|공고|지원|취업|구직/);
  assert.equal(JSON.stringify(employed).includes("새싹형"), false);
  assert.match(employed.archetype, /성장파|열정파|안정파|현실파|감성파/);
});

test("heterogeneous charts produce non-converged deterministic fortune scores", () => {
  const date = new Date("2026-09-27T03:00:00Z");
  const scores = people.map((person) => generateDeterministicFortune(person, date).overallScore);
  assert.ok(new Set(scores).size >= 3, `expected score diversity, got ${scores.join(",")}`);
});

test("daily color and keyword change with the dated daily signal", () => {
  const start = Date.parse("2026-09-27T03:00:00Z");
  const week = Array.from({ length: 7 }, (_, day) =>
    generateDeterministicFortune(people[0], new Date(start + day * 86_400_000)),
  );
  assert.ok(new Set(week.map((result) => result.lucky.color)).size >= 3);
  assert.ok(new Set(week.map((result) => result.lucky.keyword)).size >= 3);
  assert.deepEqual(
    week[0].lucky,
    generateDeterministicFortune(people[0], new Date(start)).lucky,
  );
});

test("compatibility scores are deterministic and symmetric", () => {
  const now = new Date("2026-09-27T03:00:00Z");
  const forward = generateDeterministicCompatibility(people[0], people[1], now);
  const reverse = generateDeterministicCompatibility(people[1], people[0], now);
  assert.equal(forward.score, reverse.score);
  assert.deepEqual(
    [forward.attraction.score, forward.communication.score, forward.rhythm.score, forward.trust.score, forward.today.score],
    [reverse.attraction.score, reverse.communication.score, reverse.rhythm.score, reverse.trust.score, reverse.today.score],
  );
});

test("fortune and compatibility remain local without an OpenAI credential", async () => {
  const previous = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    const fortune = await generateFortune(people[0]);
    const compatibility = await generateCompatibility(people[0], people[1]);
    assert.equal(typeof fortune.overallScore, "number");
    assert.equal(typeof compatibility.score, "number");
  } finally {
    if (previous) process.env.OPENAI_API_KEY = previous;
  }
});

test("compatibility explains actual partner signals without repeating type prefixes", () => {
  const now=new Date('2026-10-05T03:00:00Z');
  const pairs=people.slice(1).map(other=>generateDeterministicCompatibility(people[0],other,now));
  assert.ok(new Set(pairs.map(r=>JSON.stringify([r.attraction,r.communication,r.rhythm,r.trust]))).size>=3);
  for(const result of pairs) {
    assert.equal(result.attraction.text.includes(' + '),false);
    assert.equal(result.relationshipStyles.personA,generateDeterministicCompatibility(people[0],people[1],now).relationshipStyles.personA);
  }
  const before=generateDeterministicCompatibility(people[0],people[1],new Date('2026-10-05T14:59:59Z'));
  const after=generateDeterministicCompatibility(people[0],people[1],new Date('2026-10-05T15:00:01Z'));
  assert.notEqual(before.dateLabel,after.dateLabel);
  assert.equal(before.score,after.score,'base pair score remains stable across daily date change');
  assert.notDeepEqual(before.today,after.today,'dated flow follows changed day, not random score');
});
