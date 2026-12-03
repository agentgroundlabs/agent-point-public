import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCharacterAuth } from "@/lib/character/auth";
import { resolveVenueEndpoint } from "@/lib/endpoint";
import { newTrafficClass } from "@/lib/growth/traffic";
import { ANALYTICS_VERSION, eventNames, features, metadataSchema } from "@/lib/growth/taxonomy";
export { ANALYTICS_VERSION } from "@/lib/growth/taxonomy";
export const RANKING_VERSION = "exposure-bayes-v1";
const COOKIE = "point_visitor_v1";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const uuid = z.string().uuid();

export async function telemetryContext(sessionId?: string, create = false, qa = false, bot = false, endpointId?: string) {
  const jar = await cookies();
  let raw = jar.get(COOKIE)?.value;
  let visitor = raw ? await prisma.analyticsVisitor.findUnique({ where: { secretHash: hash(raw) } }) : null;
  const auth = await getCharacterAuth();
  // A restored/switched account must not take over another account's visitor history.
  if (visitor?.userId && auth && visitor.userId !== auth.userId) visitor = null;
  if (!visitor && create) {
    raw = randomBytes(32).toString("base64url");
    const trafficClass = auth?.user.trafficClass ?? await newTrafficClass(qa, bot);
    visitor = await prisma.analyticsVisitor.create({ data: { secretHash: hash(raw), trafficClass, userId: auth?.userId } });
    jar.set(COOKIE, raw, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 90 * 86400 });
  }
  if (!visitor) return { userId: auth?.userId, trafficClass: auth?.user.trafficClass ?? "unattributed", endpointId };
  if (auth && !visitor.userId) visitor = await prisma.analyticsVisitor.update({ where: { id: visitor.id }, data: { userId: auth.userId } });
  const trafficClass = auth && auth.user.trafficClass !== "customer" ? auth.user.trafficClass : visitor.trafficClass;
  if (visitor.trafficClass !== trafficClass) visitor = await prisma.analyticsVisitor.update({ where: { id: visitor.id }, data: { trafficClass } });
  let session = uuid.safeParse(sessionId).success ? await prisma.analyticsSession.findUnique({ where: { id: sessionId } }) : null;
  if (!session && create && endpointId && uuid.safeParse(sessionId).success) {
    session = await prisma.analyticsSession.upsert({ where: { id: sessionId! }, create: { id: sessionId!, visitorId: visitor.id, endpointId }, update: {} });
  }
  if (session?.visitorId !== visitor.id) session = null;
  return { visitorId: visitor.id, userId: auth?.userId ?? visitor.userId ?? undefined, sessionId: session?.id, endpointId: session?.endpointId ?? endpointId, trafficClass };
}

export type TelemetryInput = {
  dedupeKey: string; occurredAt?: Date; name: string; feature: string; authority: "server" | "client";
  visitorId?: string | null; userId?: string | null; sessionId?: string | null; endpointId?: string | null;
  trafficClass?: string; worldVersionId?: string | null; requestId?: string | null; metadata?: Prisma.InputJsonObject;
};
export async function recordTelemetry(input: TelemetryInput, db: Pick<typeof prisma, "analyticsEvent"> = prisma) {
  z.enum(eventNames).parse(input.name); z.enum(features).parse(input.feature);
  const metadata = metadataSchema.parse(input.metadata ?? {});
  return db.analyticsEvent.upsert({ where: { dedupeKey: input.dedupeKey }, create: { ...input, metadata, trafficClass: input.trafficClass ?? "unattributed", version: ANALYTICS_VERSION }, update: {} }).catch(async (error: unknown) => {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") return db.analyticsEvent.findUniqueOrThrow({ where: { dedupeKey: input.dedupeKey } });
    throw error;
  });
}

export async function requestTelemetryContext(request: Request, endpointId?: string) {
  const publicId = request.headers.get("x-point-public-id");
  const endpoint = !endpointId && publicId && /^ep_[A-Za-z0-9_-]{8,12}$/.test(publicId) ? await resolveVenueEndpoint(publicId) : null;
  return telemetryContext(request.headers.get("x-point-session") ?? undefined, true, false, /bot|crawler|spider|headless/i.test(request.headers.get("user-agent") ?? ""), endpointId ?? endpoint?.id);
}

export async function recordServerOutcome(request: Request, feature: string, name: string, endpointId?: string, code?: string) {
  let requestId = request.headers.get("x-point-request-id");
  if (!uuid.safeParse(requestId).success) { requestId = crypto.randomUUID(); request.headers.set("x-point-request-id", requestId); }
  const current = await requestTelemetryContext(request, endpointId);
  const prior = name !== "requested" && (current.userId || current.visitorId) ? await prisma.analyticsEvent.findFirst({ where: {
    requestId, name: "requested", feature, authority: "server", ...(current.userId ? { userId: current.userId } : { visitorId: current.visitorId }),
  }, orderBy: { createdAt: "asc" }, select: { userId: true, visitorId: true, sessionId: true, endpointId: true, trafficClass: true } }) : null;
  const context = prior ?? current;
  return recordTelemetry({ ...context, endpointId: endpointId ?? context.endpointId,
    dedupeKey: `${context.userId ?? context.visitorId ?? "anonymous"}:${requestId}:${feature}:${name}`,
    name, feature, authority: "server", requestId, metadata: code ? { code: /^[a-z][a-z0-9_]{0,63}$/.test(code) ? code : "unknown_error" } : {} });
}
