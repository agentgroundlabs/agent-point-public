import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireCharacterAdmin } from "@/lib/character/admin-auth";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(5).max(3000),
  sourceTicketId: z.string().uuid().optional(),
  requestKey: z.string().uuid(),
}).strict();
const updateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["open", "in_progress", "resolved"]),
}).strict();

export async function GET(request: NextRequest) {
  const auth = requireCharacterAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const tickets = await prisma.developmentTicket.findMany({
    orderBy: { createdAt: "desc" }, take: 100,
    include: { sourceTicket: { select: { ticketCode: true } } },
  });
  return NextResponse.json({ tickets }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const auth = requireCharacterAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const prior = await prisma.developmentTicket.findUnique({ where: { requestKey: parsed.data.requestKey } });
  if (prior) return NextResponse.json({ ticket: prior, replayed: true });
  if (parsed.data.sourceTicketId && !await prisma.supportTicket.findUnique({ where: { id: parsed.data.sourceTicketId }, select: { id: true } })) {
    return NextResponse.json({ error: "source_not_found" }, { status: 404 });
  }
  const ticket = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`development:${parsed.data.requestKey}`}, 0))`;
    const existing = await tx.developmentTicket.findUnique({ where: { requestKey: parsed.data.requestKey } });
    if (existing) return existing;
    return tx.developmentTicket.create({ data: { ...parsed.data, ticketCode: `DEV-${crypto.randomUUID().slice(0, 8).toUpperCase()}` } });
  });
  return NextResponse.json({ ticket }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = requireCharacterAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const result = await prisma.developmentTicket.updateMany({
    where: { id: parsed.data.id },
    data: { status: parsed.data.status, resolvedAt: parsed.data.status === "resolved" ? new Date() : null },
  });
  if (!result.count) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ applied: true });
}
