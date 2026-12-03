import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireCharacterAdmin } from "@/lib/character/admin-auth";
import { CHARACTER_POLICY_VERSION } from "@/lib/character/config";
import { prisma } from "@/lib/prisma";

const actionSchema = z.object({
  action: z.enum(["reply", "resolve", "triage"]),
  message: z.string().trim().min(1).max(1000).optional(),
  reason: z.string().trim().min(1).max(300),
  idempotencyKey: z.string().uuid(),
}).strict().superRefine((value, ctx) => {
  if (value.action === "reply" && !value.message) ctx.addIssue({ code: "custom", message: "message_required" });
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = requireCharacterAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { id } = await context.params;
  const ticket = await prisma.supportTicket.findUnique({ where: { id }, select: { id: true } });
  if (!ticket) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const prior = await prisma.supportAudit.findUnique({ where: { idempotencyKey: parsed.data.idempotencyKey } });
  if (prior) return NextResponse.json({ applied: true, replayed: true });
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${id} FOR UPDATE`;
    if (await tx.supportAudit.findUnique({ where: { idempotencyKey: parsed.data.idempotencyKey } })) return;
    if (parsed.data.action === "reply") {
      await tx.supportMessage.create({ data: { ticketId: id, actorType: "human", content: parsed.data.message! } });
      await tx.supportTicket.update({ where: { id }, data: { status: "answered" } });
    } else if (parsed.data.action === "resolve") {
      await tx.supportTicket.update({ where: { id }, data: { status: "resolved", resolvedAt: new Date() } });
    }
    await tx.supportAudit.create({ data: { ticketId: id, actor: "owner", action: parsed.data.action, reason: parsed.data.reason, policyVersion: CHARACTER_POLICY_VERSION, idempotencyKey: parsed.data.idempotencyKey } });
  });
  return NextResponse.json({ applied: true });
}
