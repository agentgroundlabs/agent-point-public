import { NextRequest, NextResponse } from "next/server";
import { requireCharacterAdmin } from "@/lib/character/admin-auth";
import { getCharacterConfig } from "@/lib/character/config";
import { kstParts } from "@/lib/character/usage";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const auth = requireCharacterAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { dayKst, monthKst } = kstParts();
  const [users, conversations, photos, pendingPhotos, failedJobs, tickets, dailyCost, monthlyCost] = await Promise.all([
    prisma.characterUser.count({ where: { status: "active" } }),
    prisma.characterConversation.count(),
    prisma.photoRequest.count({ where: { status: "succeeded" } }),
    prisma.photoRequest.count({ where: { status: { in: ["queued", "running"] } } }),
    prisma.generationJob.count({ where: { kind: "scene_image", status: { in: ["failed", "reconciliation_required"] } } }),
    prisma.supportTicket.findMany({ select: { id: true, ticketCode: true, category: true, status: true, createdAt: true, messages: { select: { actorType: true, content: true }, orderBy: { createdAt: "asc" }, take: 8 } }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.budgetReservation.aggregate({ where: { dayKst, status: { in: ["reserved", "committed"] } }, _sum: { amountMicros: true } }),
    prisma.budgetReservation.aggregate({ where: { monthKst, status: { in: ["reserved", "committed"] } }, _sum: { amountMicros: true } }),
  ]);
  const config = getCharacterConfig();
  return NextResponse.json({
    dayKst, monthKst,
    users, conversations, photos, pendingPhotos, failedJobs, tickets,
    budget: {
      dailyUsedUsd: Number(dailyCost._sum.amountMicros ?? 0n) / 1_000_000,
      dailyLimitUsd: config.dailyBudgetUsd,
      monthlyUsedUsd: Number(monthlyCost._sum.amountMicros ?? 0n) / 1_000_000,
      monthlyLimitUsd: config.monthlyBudgetUsd,
    },
  }, { headers: { "cache-control": "no-store" } });
}
