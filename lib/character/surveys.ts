import { prisma } from "@/lib/prisma";
import { recordTelemetry } from "@/lib/operations/telemetry";
import { SURVEY_VERSION, surveyEligible, type SurveyKind, type SurveyState, surveyActionSchema } from "./survey-contract";
import type { z } from "zod";

const eventNames = ["intent_survey_shown", "intent_survey_answered", "intent_survey_dismissed"];
async function context(db: Pick<typeof prisma, "characterConversation" | "characterMessage" | "photoRequest" | "characterEvent">, userId: string, conversationId: string) {
  const conversation = await db.characterConversation.findFirst({
    where: { id: conversationId, userId, status: "active" },
    select: { id: true, worldVersionId: true, sourceEndpointId: true, user: { select: { trafficClass: true } } },
  });
  if (!conversation) throw new Error("survey_not_found");
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
  const [turns, photos, events] = await Promise.all([
    db.characterMessage.count({ where: { conversationId, role: "user", turnId: { not: null } } }),
    db.photoRequest.count({ where: { userId, quotaDate: day, status: "succeeded", delivery: { isNot: null } } }),
    db.characterEvent.findMany({ where: { userId, eventName: { in: eventNames }, AND: [
      { metadata: { path: ["conversationId"], equals: conversationId } },
      { metadata: { path: ["surveyVersion"], equals: SURVEY_VERSION } },
    ] }, select: { metadata: true } }),
  ]);
  const states = (["chat_20", "photo_3"] as SurveyKind[]).map(kind => {
    const history = events.map(e => e.metadata as Record<string, unknown>).filter(e => e.kind === kind)
      .sort((a, b) => Number(a.revision) - Number(b.revision));
    const latest = history.at(-1);
    return { kind, eligible: Boolean(latest) || surveyEligible(kind, turns, photos),
      shown: Boolean(latest), dismissed: latest?.dismissed === true, revision: Number(latest?.revision ?? 0),
      chatOption: typeof latest?.chatOption === "string" ? latest.chatOption : null,
      photoOption: typeof latest?.photoOption === "string" ? latest.photoOption : null } satisfies SurveyState;
  });
  return { conversation, states, turns, photos };
}

export async function getSurveys(userId: string, conversationId: string) {
  return prisma.$transaction(async tx => (await context(tx, userId, conversationId)).states);
}

export async function updateSurvey(userId: string, conversationId: string, input: z.infer<typeof surveyActionSchema>, visit: { sessionId?: string; visitorId?: string } = {}) {
  return prisma.$transaction(async tx => {
    // Serialize tabs, answer changes and retries without collecting message text.
    await tx.$queryRaw`SELECT id FROM character_conversations WHERE id = ${conversationId} AND user_id = ${userId} FOR UPDATE`;
    const ctx = await context(tx, userId, conversationId);
    const current = ctx.states.find(s => s.kind === input.kind)!;
    const eventId = `survey:${userId}:${input.requestId}`;
    const prior = await tx.characterEvent.findUnique({ where: { eventId }, select: { metadata: true } });
    if (prior) {
      const metadata = prior.metadata as Record<string, unknown>;
      if (metadata.conversationId !== conversationId || metadata.kind !== input.kind) throw new Error("survey_conflict");
      return current;
    }
    if (!current.eligible) throw new Error("survey_not_eligible");
    if (input.action === "shown" && current.shown) return current;
    if (input.expectedRevision !== current.revision) throw new Error("survey_conflict");
    if (input.action !== "shown" && !current.shown) throw new Error("survey_not_shown");
    const state: SurveyState = { ...current, shown: true, revision: current.revision + 1,
      dismissed: input.action === "dismiss" ? true : input.action === "answer" ? false : current.dismissed,
      chatOption: input.chatOption !== undefined ? input.chatOption : current.chatOption,
      photoOption: input.photoOption !== undefined ? input.photoOption : current.photoOption };
    const eventName = `intent_survey_${input.action === "answer" ? "answered" : input.action === "shown" ? "shown" : "dismissed"}`;
    const metadata = { surveyVersion: SURVEY_VERSION, conversationId, kind: input.kind, revision: state.revision,
      dismissed: state.dismissed, chatOption: state.chatOption, photoOption: state.photoOption,
      completedTurns: ctx.turns, deliveredPhotosToday: ctx.photos };
    await tx.characterEvent.create({ data: { eventId, eventName, occurredAt: new Date(), userId, sessionId: visit.sessionId, worldVersionId: ctx.conversation.worldVersionId,
      sourceEndpointId: ctx.conversation.sourceEndpointId, policyVersion: SURVEY_VERSION,
      metadata: { ...metadata, runtime: process.env.RAILWAY_ENVIRONMENT_NAME === "production" ? "production" : "local" } } });
    await recordTelemetry({ ...visit, dedupeKey: eventId, name: eventName, feature: "character", authority: "server", userId,
      endpointId: ctx.conversation.sourceEndpointId, worldVersionId: ctx.conversation.worldVersionId,
      trafficClass: ctx.conversation.user.trafficClass, metadata }, tx);
    return state;
  }, { timeout: 15000 });
}
