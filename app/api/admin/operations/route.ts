import { NextRequest, NextResponse } from "next/server";
import { requireCharacterAdmin } from "@/lib/character/admin-auth";
import { operationsReport } from "@/lib/operations/report";
export async function GET(request: NextRequest) {
  const auth = requireCharacterAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  return NextResponse.json(await operationsReport(Number(request.nextUrl.searchParams.get("days") ?? 30)), { headers: { "cache-control": "no-store" } });
}

import { candidateSchema, reviewSchema, createCandidate, reviewCandidate } from "@/lib/operations/content";
import { prisma } from "@/lib/prisma";
export async function POST(request: NextRequest) {
  const auth = requireCharacterAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json().catch(() => null);
  try {
    if (body?.action === "candidate") return NextResponse.json(await createCandidate(candidateSchema.parse(body.input)));
    if (body?.action === "review") return NextResponse.json(await reviewCandidate(reviewSchema.parse(body.input)));
    if (body?.action === "catalog") {
      const catalog = await prisma.characterWorldVersion.findMany({
        where: { status: "active" },
        include: { variants: true, world: { include: { characters: { include: { versions: { orderBy: { version: "desc" }, take: 1 } } } } } },
      });
      return NextResponse.json(catalog);
    }

    if (body?.action === "support_queue") {
      const tickets = await prisma.supportTicket.findMany({ where: { status: { in: ["open", "needs_human"] }, audits: { none: { action: "triage" } } }, orderBy: { createdAt: "asc" }, take: 5,
        include: { messages: { orderBy: { createdAt: "asc" }, take: 12 }, audits: true } });
      return NextResponse.json(await Promise.all(tickets.map(async ticket => ({
        id: ticket.id, ticketCode: ticket.ticketCode, category: ticket.category, status: ticket.status, createdAt: ticket.createdAt, lastViewedAt: ticket.lastViewedAt,
        messages: ticket.messages.map(m => ({ actorType: m.actorType, content: m.content, createdAt: m.createdAt })),
        recentEvents: await prisma.characterEvent.findMany({ where: { userId: ticket.userId }, select: { eventName: true, requestId: true, occurredAt: true }, orderBy: { occurredAt: "desc" }, take: 20 }),
        recentPhotos: await prisma.photoRequest.findMany({ where: { userId: ticket.userId }, select: { status: true, source: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 5 }),
      }))));
    }
    if (body?.action === "candidates") return NextResponse.json(await prisma.contentCandidate.findMany({ orderBy: { createdAt: "desc" }, take: 30 }));
    return NextResponse.json({ error: "invalid_action" }, { status: 400 });
  } catch { return NextResponse.json({ error: "invalid_or_unreviewed_content" }, { status: 400 }); }
}
