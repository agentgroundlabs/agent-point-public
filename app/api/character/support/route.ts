import { recordTelemetry, requestTelemetryContext } from "@/lib/operations/telemetry";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireCharacterAuth } from "@/lib/character/auth";
import { characterApiError } from "@/lib/character/http";
import { answerSupportTicket } from "@/lib/character/support";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
  category: z.enum(["account", "photo", "usage", "safety", "privacy", "other"]),
  message: z.string().trim().min(5).max(1000),
  clientRequestId: z.string().uuid(),
  context: z.object({orderId:z.string().max(80).optional(),usageId:z.string().cuid().optional(),imageRequestId:z.string().cuid().optional()}).strict().optional(),
}).strict();

export async function GET(request: NextRequest) {
  try {
    const auth = await requireCharacterAuth();
    const tickets = await prisma.supportTicket.findMany({
      where: { userId: auth.userId },
      select: { id: true, ticketCode: true, category: true, status: true, createdAt: true, messages: { select: { actorType: true, content: true, createdAt: true }, orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "desc" }, take: 20,
    });
    if (request.nextUrl.searchParams.get("read") === "1") await prisma.supportTicket.updateMany({ where: { id: { in: tickets.map(t => t.id) }, userId: auth.userId }, data: { lastViewedAt: new Date() } });
    return NextResponse.json({ tickets }, { headers: { "cache-control": "no-store" } });
  } catch (error) { console.error("support_request_failed", error && typeof error === "object" && "code" in error ? String(error.code) : "unknown"); return characterApiError(error); }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireCharacterAuth();
    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const contextIds=parsed.data.context??{};
    if(contextIds.orderId && !await prisma.paymentOrder.count({where:{id:contextIds.orderId,userId:auth.userId}})||contextIds.usageId && !await prisma.productUsage.count({where:{id:contextIds.usageId,userId:auth.userId}})||contextIds.imageRequestId && !await prisma.photoRequest.count({where:{id:contextIds.imageRequestId,userId:auth.userId}}))return NextResponse.json({error:"invalid_context"},{status:400});
    const prior = await prisma.supportTicket.findFirst({
      where: { userId: auth.userId, relatedOperationId: parsed.data.clientRequestId },
      select: { id: true, ticketCode: true, status: true, messages: { select: { actorType: true, content: true }, orderBy: { createdAt: "asc" } } },
    });
    if (prior) return NextResponse.json({ ticketCode: prior.ticketCode, ticketId: prior.id, status: prior.status, messages: prior.messages });
    const ticket = await prisma.$transaction(async tx => {
      const dedupeKey = `${auth.userId}:${parsed.data.clientRequestId}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${dedupeKey}, 0))`;
      const existing = await tx.supportTicket.findUnique({ where: { dedupeKey } });
      if (existing) return existing;
      return tx.supportTicket.create({ data: {
        userId: auth.userId, sessionId: auth.sessionId, dedupeKey,
        ticketCode: crypto.randomUUID().slice(0, 8).toUpperCase(),
        category: parsed.data.category, relatedOperationId: parsed.data.clientRequestId,
        messages: { create: { userId: auth.userId, actorType: "user", content: parsed.data.message } },
      } });
    });
    if(Object.keys(contextIds).length)await prisma.supportAudit.upsert({where:{idempotencyKey:`context:${ticket.id}`},update:{},create:{ticketId:ticket.id,actor:"request-validator",action:"link_owned_context",policyVersion:"support-context-v1",idempotencyKey:`context:${ticket.id}`,result:contextIds}});
    await answerSupportTicket(ticket.id);
    const context = await requestTelemetryContext(request, auth.user.acquisitionEndpointId ?? undefined);
    await recordTelemetry({ ...context, userId: auth.userId, dedupeKey: `support:${ticket.id}`, name: "submitted", feature: "support", authority: "server", requestId: parsed.data.clientRequestId, metadata: { category: ticket.category } });
    const updated = await prisma.supportTicket.findUniqueOrThrow({ where: { id: ticket.id }, select: { id: true, ticketCode: true, status: true, messages: { select: { actorType: true, content: true }, orderBy: { createdAt: "asc" } } } });
    return NextResponse.json({ ticketId: updated.id, ticketCode: updated.ticketCode, status: updated.status, messages: updated.messages }, { status: 201 });
  } catch (error) { console.error("support_request_failed", error && typeof error === "object" && "code" in error ? String(error.code) : "unknown"); return characterApiError(error); }
}
