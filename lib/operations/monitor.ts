import { prisma } from "@/lib/prisma";
import { getCharacterConfig } from "@/lib/character/config";
import { recordProviderCostAndReleaseQuota, releaseUsage, commitQuotaOnly, kstParts } from "@/lib/character/usage";
import { incidentAction, providerFailure, providerRecovered } from "@/lib/operations/incidents";
import { notifyOwner } from "@/lib/operations/notify";
let running = false;
const kst = (date: Date) => date.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", hour12: false });
export async function deliverIncidents() {
  const pending = await prisma.operationalIncident.findMany({ where: { OR: [{ status: "open", notifiedAt: null }, { status: "recovered", notifiedAt: { not: null }, recoveryNotifiedAt: null }] }, take: 10 });
  for (const pendingItem of pending) await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT key FROM operational_incidents WHERE key = ${pendingItem.key} FOR UPDATE`;
    const item = await tx.operationalIncident.findUniqueOrThrow({ where: { key: pendingItem.key } });
    if (item.status === "open" ? item.notifiedAt : (!item.notifiedAt || item.recoveryNotifiedAt)) return;
    const recovered = item.status === "recovered";
    await notifyOwner(`${item.simulated ? "[모의훈련] " : ""}POINT ${recovered ? "복구 확인" : "장애/운영 알림"}\n발생: ${kst(item.firstSeenAt)} KST\n기능: ${item.feature}\n확인된 상태: ${item.cause}${recovered ? `\n복구 확인: ${kst(item.recoveredAt!)} KST` : ""}\n자동 조치: ${recovered ? "정상 상태 재확인, 장애 묶음 종료" : "같은 원인 묶음 알림, 반복 유료 호출 제한"}\n운영자 조치: ${recovered ? "추가 조치 없음" : incidentAction(item.cause)}`);
    await tx.operationalIncident.update({ where: { key: item.key }, data: recovered ? { recoveryNotifiedAt: new Date() } : { notifiedAt: new Date() } });
  }, { timeout: 15000 });
}
export async function tickOperationsMonitor() {
  if (running) return; running = true;
  try {
    const now = new Date(); const { dayKst, monthKst } = kstParts(); const config = getCharacterConfig();
    // Reconcile process-death text reservations; never resubmit an ambiguous provider request.
    const orphanMessages=await prisma.trialUsageLedger.findMany({where:{kind:"message",status:"reserved",createdAt:{lt:new Date(Date.now()-15*60000)}},take:50});
    for(const row of orphanMessages){const op=await prisma.operationRun.findUnique({where:{key:`chat:${row.userId}:${row.requestId}`}});if(!op)await releaseUsage(row.userId,row.requestId,"message");}
    const staleText = await prisma.operationRun.findMany({ where: { kind: "chat-request", status: "running", startedAt: { lt: new Date(Date.now()-10*60_000) } }, take: 20 });
    for (const op of staleText) {
      const [,userId,requestId] = op.key.split(":");
      if (!userId || !requestId) continue;
      const budget = await prisma.budgetReservation.findUnique({ where: { reservationKey: `message:${userId}:${requestId}` } });
      const message=await prisma.characterMessage.findFirst({where:{requestId,role:"user",conversation:{userId}},select:{turnId:true,conversationId:true}});
      if(message?.turnId && await prisma.characterMessage.count({where:{conversationId:message.conversationId,turnId:message.turnId,role:"assistant"}})){await commitQuotaOnly(userId,requestId,"message");await prisma.operationRun.update({where:{key:op.key},data:{status:"succeeded",finishedAt:now}});continue;}
      if (budget?.status === "reserved") await recordProviderCostAndReleaseQuota({ userId, requestId, kind: "message", category: "conversation_uncertain", modelId: config.textModel, estimatedCostMicros: budget.amountMicros });
      await prisma.operationRun.updateMany({ where: { key: op.key, status: "running" }, data: { status: "uncertain", errorCode: "worker_interrupted", finishedAt: now } });
      await providerFailure("character", "worker_interrupted");
    }
    await prisma.operationalIncident.updateMany({ where: { status: "open", OR: [{ feature: { startsWith: "daily-budget:", not: `daily-budget:${dayKst}` } }, { feature: { startsWith: "monthly-budget:", not: `monthly-budget:${monthKst}` } }] }, data: { status: "recovered", recoveredAt: now } });
    const { ledgerAudit } = await import("@/lib/commerce/report");
    const ledgerProblems = await ledgerAudit();
    if (ledgerProblems.length) await providerFailure("point-ledger", "ledger_mismatch"); else await providerRecovered("point-ledger");
    const [daily, monthly, staleJobs, staleTickets, heartbeat] = await Promise.all([
      prisma.budgetReservation.aggregate({ where: { dayKst, status: { in: ["reserved","committed"] } }, _sum: { amountMicros: true } }),
      prisma.budgetReservation.aggregate({ where: { monthKst, status: { in: ["reserved","committed"] } }, _sum: { amountMicros: true } }),
      prisma.generationJob.count({ where: { status: { in: ["queued","running"] }, createdAt: { lt: new Date(Date.now()-20*60_000) } } }),
      prisma.supportTicket.count({ where: { status: { in: ["open","needs_human"] }, createdAt: { lt: new Date(Date.now()-24*3600_000) } } }),
      prisma.operationRun.findUnique({ where: { key: "openclaw-heartbeat" } }),
    ]);
    for (const [feature, used, cap] of [[`daily-budget:${dayKst}`,Number(daily._sum.amountMicros??0n)/1e6,config.dailyBudgetUsd],[`monthly-budget:${monthKst}`,Number(monthly._sum.amountMicros??0n)/1e6,config.monthlyBudgetUsd]] as const) {
      if (used >= cap*0.8) await providerFailure(feature, used >= cap ? "application_budget_exhausted" : "application_budget_80pct");
    }
    if (staleJobs) await providerFailure("photo-worker","queue_stale"); else await providerRecovered("photo-worker");
    if (staleTickets) await providerFailure("support","unanswered_over_24h"); else await providerRecovered("support");
    if (heartbeat && now.getTime()-heartbeat.startedAt.getTime()>10*60_000) await providerFailure("openclaw","heartbeat_missing");
    else if (heartbeat) await providerRecovered("openclaw");
    const overdue = await prisma.operationRun.findMany({ where: { nextRunAt: { lt: new Date(Date.now()-2*3600_000) }, kind: { in: ["daily-report","weekly-report","content-review"] } }, select: { kind: true } });
    for (const job of overdue) await providerFailure(job.kind,"scheduled_job_overdue");
    await prisma.operationRun.upsert({ where: { key: "service-monitor" }, create: { key: "service-monitor", kind: "monitor", status: "succeeded", finishedAt: now, nextRunAt: new Date(Date.now()+60_000) }, update: { status: "succeeded", startedAt: now, finishedAt: now, nextRunAt: new Date(Date.now()+60_000), errorCode: null } });
    const tickets = await prisma.supportTicket.findMany({ where: { ownerReportedAt: null }, select: { id: true, ticketCode: true, category: true, status: true }, take: 5 });
    for (const candidate of tickets) await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${candidate.id} FOR UPDATE`;
      const ticket = await tx.supportTicket.findUnique({ where: { id: candidate.id } });
      if (!ticket || ticket.ownerReportedAt) return;
      await notifyOwner(`POINT-CS 새 문의 ${ticket.ticketCode}\n접수: ${kst(ticket.createdAt)} KST\n분류: ${ticket.category}, 상태: ${ticket.status}\n자동 조치: 접수 및 기본 안내 완료\n다음 조치: 인증된 운영 화면에서 문의/로그 확인. 고객 원문은 알림에 복제하지 않음.`);
      await tx.supportTicket.update({ where: { id: ticket.id }, data: { ownerReportedAt: now } });
    }, { timeout: 15000 });
    await deliverIncidents();
  } finally { running = false; }
}
