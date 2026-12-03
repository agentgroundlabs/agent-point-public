import { SURVEY_VERSION } from "./survey-contract";

type SurveyEvent = { userId: string | null; eventName: string; metadata: unknown };
export function summarizeIntentSurveys(events: SurveyEvent[]) {
  const instances = new Map<string, { userId: string; kind: string; shown: boolean; latest: Record<string, unknown> }>();
  for (const event of events) {
    const m = event.metadata as Record<string, unknown> | null;
    if (!event.userId || !m || m.surveyVersion !== SURVEY_VERSION || typeof m.conversationId !== "string" || !["chat_20", "photo_3"].includes(String(m.kind))) continue;
    const key = `${event.userId}:${m.conversationId}:${m.kind}`;
    const entry = instances.get(key) ?? { userId: event.userId, kind: String(m.kind), shown: false, latest: {} };
    if (event.eventName === "intent_survey_shown") entry.shown = true;
    if (Number(m.revision) > Number(entry.latest.revision ?? -1)) entry.latest = m;
    instances.set(key, entry);
  }
  return Object.fromEntries(["chat_20", "photo_3"].map(kind => {
    const cohort = [...instances.values()].filter(s => s.kind === kind && s.shown);
    const chat: Record<string, number> = {}; const photo: Record<string, number> = {};
    let complete = 0; let partial = 0; let dismissed = 0;
    for (const { latest: m } of cohort) {
      if (typeof m.chatOption === "string") chat[m.chatOption] = (chat[m.chatOption] ?? 0) + 1;
      if (typeof m.photoOption === "string") photo[m.photoOption] = (photo[m.photoOption] ?? 0) + 1;
      if (m.chatOption && m.photoOption) complete++;
      else if (m.chatOption || m.photoOption) partial++;
      if (m.dismissed) dismissed++;
    }
    return [kind, { shown: cohort.length, shownUsers: new Set(cohort.map(s => s.userId)).size,
      complete, partial, unanswered: cohort.length - complete - partial, dismissed,
      responseRatePct: cohort.length ? Math.round(complete / cohort.length * 1000) / 10 : null,
      chat, photo }];
  }));
}
