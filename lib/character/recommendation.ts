export type CharacterSignalEvent = {
  worldVersionId: string | null;
  eventName: string;
};

export type CharacterRecommendationItem = {
  worldVersionId: string;
  tags: Record<string, string>;
};

const EVENT_WEIGHTS: Record<string, number> = {
  world_open: 1,
  first_reply: 3,
  turn_completed: 0.75,
  scene_completed: 5,
  character_return_after_checkout: 7,
  content_hidden: -8,
  content_reported: -12,
};

export function buildCharacterSignalScores(events: CharacterSignalEvent[]) {
  const grouped = new Map<string, Map<string, number>>();
  for (const event of events) {
    if (!event.worldVersionId || EVENT_WEIGHTS[event.eventName] === undefined) continue;
    const counts = grouped.get(event.worldVersionId) ?? new Map<string, number>();
    counts.set(event.eventName, (counts.get(event.eventName) ?? 0) + 1);
    grouped.set(event.worldVersionId, counts);
  }
  const scores = new Map<string, number>();
  for (const [worldVersionId, counts] of grouped) {
    let score = 0;
    for (const [eventName, count] of counts) {
      const boundedCount = eventName === "turn_completed" ? Math.min(count, 8) : Math.min(count, 3);
      score += (EVENT_WEIGHTS[eventName] ?? 0) * boundedCount;
    }
    scores.set(worldVersionId, score);
  }
  return scores;
}

function explicitPreferenceScore(tags: Record<string, string>, preferences: Record<string, unknown>) {
  let score = 0;
  if (preferences.pace === tags.pace) score += 8;
  if (preferences.mood === "tense" && ["tension", "suspense"].includes(tags.emotion)) score += 7;
  if (preferences.mood === "calm" && tags.emotion === "curiosity") score += 5;
  if (preferences.mood === "bright" && ["humor", "excitement"].includes(tags.emotion)) score += 7;
  if (preferences.romance === "high" && ["rival", "contract"].includes(tags.relationship)) score += 4;
  if (preferences.romance === "low" && tags.relationship === "stranger") score += 3;
  return score;
}

function editorialScore(tags: Record<string, string>) {
  if (["comfort", "action", "clarity"].includes(tags.purpose)) return 4;
  if (tags.editorial === "flagship_high_drama") return 3;
  if (tags.editorial === "high_drama") return 2;
  return 0;
}

export function rankCharacterRecommendations<T extends CharacterRecommendationItem>(input: {
  items: T[];
  preferences?: Record<string, unknown>;
  personalScores?: Map<string, number>;
  globalScores?: Map<string, number>;
  stableTieBreaker: (worldVersionId: string) => number;
}) {
  const preferences = input.preferences ?? {};
  const personalScores = input.personalScores ?? new Map<string, number>();
  const globalScores = input.globalScores ?? new Map<string, number>();
  return input.items
    .map((item) => {
      const explicit = explicitPreferenceScore(item.tags, preferences);
      const editorial = editorialScore(item.tags);
      const personal = personalScores.get(item.worldVersionId) ?? 0;
      const global = Math.log1p(Math.max(0, globalScores.get(item.worldVersionId) ?? 0));
      const score = explicit + editorial + personal + global + input.stableTieBreaker(item.worldVersionId) / 10_000;
      const recommendationReason = explicit > 0
        ? "직접 고른 취향과 잘 맞아요"
        : personal >= 3
          ? "지난 선택과 비슷한 결이에요"
          : global > 0
            ? "지금 많이 시작하는 이야기"
            : editorial > 0
              ? "지금 먼저 볼 이야기"
              : "새로 열린 이야기";
      return { ...item, recommendationScore: score, recommendationReason };
    })
    .sort((a, b) => b.recommendationScore - a.recommendationScore);
}

export type ExposureSignal = { worldVersionId: string | null; userId: string | null; visitorId?: string | null; name: string; createdAt: Date };
// One contribution/person/world/day, with a 20-person prior. No click-count popularity.
export function exposureAdjustedScores(events: ExposureSignal[], now = new Date()) {
  const worlds = new Map<string, { seen: Set<string>; chosen: Set<string>; sustained: Set<string>; returns: Set<string> }>();
  for (const e of events) {
    const person = e.userId ?? e.visitorId;
    if (!e.worldVersionId || !person) continue;
    const ageDays = (now.getTime() - e.createdAt.getTime()) / 86400000;
    if (ageDays > 28 || ageDays < 0) continue;
    const w = worlds.get(e.worldVersionId) ?? { seen: new Set<string>(), chosen: new Set<string>(), sustained: new Set<string>(), returns: new Set<string>() };
    // Recent 7d and preceding weeks are independently capped; decay is applied below.
    const key = `${person}:${Math.floor(ageDays / 7)}`;
    if (e.name === "world_impression") w.seen.add(key);
    if (e.name === "first_reply") w.chosen.add(key);
    if (e.name === "sustained_conversation") w.sustained.add(key);
    if (e.name === "character_returned") w.returns.add(key);
    worlds.set(e.worldVersionId, w);
  }
  const weight = (s: Set<string>) => [...s].reduce((n, key) => n + Math.pow(0.7, Number(key.split(":").at(-1))), 0);
  return new Map([...worlds].map(([id,w]) => {
    // Events with no recorded impression do not create a false CTR denominator.
    const within = (s: Set<string>) => weight(new Set([...s].filter(k => w.seen.has(k))));
    return [id, (2 + within(w.chosen) + 2 * within(w.sustained) + 3 * within(w.returns)) / (20 + weight(w.seen)) * 20];
  }));
}
