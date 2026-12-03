import { metadataSchema, eventNameSchema } from "@/lib/growth/taxonomy";
import { recordTelemetry } from "@/lib/operations/telemetry";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CHARACTER_POLICY_VERSION } from "@/lib/character/config";

export async function recordCharacterEvent(input: {
  authority?: "server" | "client";
  eventId?: string;
  eventName: string;
  occurredAt?: Date;
  userId?: string;
  sessionId?: string;
  sourceEndpointId?: string;
  worldId?: string;
  worldVersionId?: string;
  variantId?: string;
  experimentId?: string;
  assignmentId?: string;
  requestId?: string;
  metadata?: Prisma.InputJsonObject;
}, db: Pick<typeof prisma, "analyticsEvent" | "analyticsSession" | "analyticsVisitor" | "characterEvent" | "characterUser"> = prisma) {
  eventNameSchema.parse(input.eventName);
  const metadata = metadataSchema.parse(input.metadata ?? {});
  const eventId = input.eventId ?? (input.requestId ? `${input.userId}:${input.requestId}:${input.eventName}` : crypto.randomUUID());
  const runtime = process.env.RAILWAY_ENVIRONMENT_NAME === "production" ? "production" : "local";
  // Resolve a VISIT id, never the authentication-session id. Async jobs inherit the original request.
  const linked = input.requestId && input.userId ? await db.analyticsEvent.findFirst({
    where: { userId: input.userId, requestId: input.requestId, name: "requested", authority: "server" }, orderBy: { createdAt: "asc" },
    select: { sessionId: true, visitorId: true, endpointId: true, trafficClass: true },
  }) : null;
  const visit = !linked && input.sessionId && input.userId ? await db.analyticsSession.findUnique({ where: { id: input.sessionId } }) : null;
  const visitor = visit ? await db.analyticsVisitor.findFirst({ where: { id: visit.visitorId, userId: input.userId } }) : null;
  const visitId = linked?.sessionId ?? (visitor ? visit?.id : null);
  const event = await db.characterEvent.upsert({
    where: { eventId },
    create: {
      eventId,
      eventName: input.eventName,
      occurredAt: input.occurredAt ?? new Date(),
      userId: input.userId,
      sessionId: visitId,
      sourceEndpointId: input.sourceEndpointId,
      worldId: input.worldId,
      worldVersionId: input.worldVersionId,
      variantId: input.variantId,
      experimentId: input.experimentId,
      assignmentId: input.assignmentId,
      requestId: input.requestId,
      policyVersion: CHARACTER_POLICY_VERSION,
      metadata: { runtime, ...metadata },
    },
    update: {},
  });
  const user = input.userId ? await db.characterUser.findUnique({ where: { id: input.userId }, select: { trafficClass: true } }) : null;
  await recordTelemetry({ dedupeKey: `character:${eventId}`, occurredAt: event.occurredAt, name: input.eventName, feature: input.eventName.startsWith("image") || input.eventName.startsWith("photo") || input.eventName === "generation_failed" ? "photo" : "character", authority: input.authority ?? "server", userId: input.userId, sessionId: visitId, visitorId: linked?.visitorId ?? visitor?.id, endpointId: linked?.endpointId ?? input.sourceEndpointId, worldVersionId: input.worldVersionId, requestId: input.requestId, trafficClass: user?.trafficClass === "test" ? "test" : linked?.trafficClass ?? user?.trafficClass ?? "unattributed", metadata }, db);
  return event;
}


export async function recordCompletedTurn(input: {
  userId: string; requestId: string; endpointId: string; conversationId: string;
  worldId: string; worldVersionId: string; firstReply: boolean; sceneCompleted: boolean; turnCount: number;
}, db: Pick<typeof prisma, "analyticsEvent" | "analyticsSession" | "analyticsVisitor" | "characterEvent" | "characterUser"> = prisma) {
  const common = { userId: input.userId, requestId: input.requestId, sourceEndpointId: input.endpointId,
    worldId: input.worldId, worldVersionId: input.worldVersionId };
  const names = ["turn_completed", ...(input.firstReply ? ["first_reply"] : []), ...(input.sceneCompleted ? ["scene_completed"] : []),
    ...(input.turnCount === 5 ? ["sustained_conversation"] : []), ...([1,3,5,10,20].includes(input.turnCount) ? ["conversation_milestone"] : [])];
  for (const eventName of names) await recordCharacterEvent({ ...common, eventName,
    metadata: { conversationId: input.conversationId, turnCount: input.turnCount } }, db);
  const requested = await db.analyticsEvent.findFirst({ where: { userId: input.userId, requestId: input.requestId, name: "requested", feature: "character", authority: "server" },
    select: { visitorId: true, sessionId: true, trafficClass: true } });
  const user = await db.characterUser.findUniqueOrThrow({ where: { id: input.userId }, select: { trafficClass: true } });
  await recordTelemetry({ ...requested, userId: input.userId, requestId: input.requestId, endpointId: input.endpointId,
    worldVersionId: input.worldVersionId, trafficClass: user.trafficClass === "test" ? "test" : requested?.trafficClass ?? user.trafficClass,
    name: "succeeded", feature: "character", authority: "server", dedupeKey: `${input.userId}:${input.requestId}:character:succeeded` }, db);
}
