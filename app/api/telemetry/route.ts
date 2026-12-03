import { resolveVenueEndpoint } from "@/lib/endpoint";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordTelemetry, telemetryContext, RANKING_VERSION } from "@/lib/operations/telemetry";
import { isRateLimited } from "@/lib/rate-limit";
export { telemetrySchema } from "@/lib/growth/taxonomy";
import { telemetrySchema, clientEventTime } from "@/lib/growth/taxonomy";
export async function POST(request: NextRequest) {
  if (isRateLimited(request, "telemetry", 2000)) return new NextResponse(null, { status: 429 });
  const parsed = telemetrySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_event" }, { status: 400 });
  const e = parsed.data;
  let occurredAt: Date;
  try { occurredAt = clientEventTime(e.occurredAt); } catch { return NextResponse.json({ error: "invalid_event_time" }, { status: 400 }); }
  const endpoint = await resolveVenueEndpoint(e.publicId);
  if (!endpoint) return new NextResponse(null, { status: 404 });
  const context = await telemetryContext(e.sessionId, true, e.qa, /bot|crawler|spider|headless/i.test(request.headers.get("user-agent") ?? ""), endpoint.id);
  if (!context.visitorId) return new NextResponse(null, { status: 400 });
  const status = await prisma.$transaction(async tx => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${e.sessionId}, 0))`;
  const session = await tx.analyticsSession.upsert({ where: { id: e.sessionId }, create: { id: e.sessionId, visitorId: context.visitorId, endpointId: endpoint.id }, update: {} });
  if (session.visitorId !== context.visitorId) return 409;
  const elapsed = Math.max(0, Math.floor((Date.now() - session.lastSeenAt.getTime()) / 1000));
  // A heartbeat can never add more activity than elapsed server time. Retries dedupe by event ID.
  const metadata = { ...e.metadata, ...(e.name === "active_time" ? { seconds: Math.min(e.metadata.seconds ?? 0, elapsed, 15) } : {}), rankingVersion: RANKING_VERSION };
  const oncePerVisit = ["visit", "feature_exposed", "form_viewed", "world_impression"].includes(e.name);
  const dedupeKey = oncePerVisit ? `${context.visitorId}:${session.id}:${e.name}:${e.feature}:${e.worldVersionId ?? endpoint.id}` : `${context.visitorId}:${e.eventId}`;
  await recordTelemetry({ ...context, sessionId: session.id, endpointId: endpoint.id, dedupeKey, occurredAt, name: e.name, feature: e.feature, authority: "client", worldVersionId: e.worldVersionId, metadata }, tx);
  if (e.name === "active_time") await tx.analyticsSession.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
  return 202;
  });
  return new NextResponse(null, { status, headers: { "cache-control": "no-store" } });
}
