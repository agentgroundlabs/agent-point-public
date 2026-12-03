import { prisma } from "@/lib/prisma";
import { processSceneImageJob } from "@/lib/character/images";
import { commitQuotaOnly, commitUsage, recordProviderCostAndReleaseQuota, releaseUsage } from "@/lib/character/usage";

let working = false;

// The database is the queue. A process restart leaves queued work intact; the
// next running web process resumes it without depending on an open HTTP request.
export async function tickImageWorker() {
  if (working) return;
  working = true;
  try {
    const unsettled = await prisma.trialUsageLedger.findMany({
      where: { kind: "image", status: "reserved" },
      select: { userId: true, requestId: true, reservationKey: true, createdAt: true },
      orderBy: { createdAt: "asc" },
      take: 100,
    });
    for (const ledger of unsettled) {
      const request = await prisma.photoRequest.findUnique({
        where: { userId_clientRequestId: { userId: ledger.userId, clientRequestId: ledger.requestId } },
        select: { status: true, generationJob: { select: { status: true, modelId: true, actualCostMicros: true } } },
      });
      if (!request && Date.now() - ledger.createdAt.getTime() > 15 * 60_000) { await releaseUsage(ledger.userId, ledger.requestId, "image"); continue; }
      if (request?.status !== "succeeded" || request.generationJob?.status !== "completed") continue;
      const budget = await prisma.budgetReservation.findUnique({ where: { reservationKey: ledger.reservationKey }, select: { id: true } });
      if (budget) {
        await commitUsage({ userId: ledger.userId, requestId: ledger.requestId, kind: "image", category: "image", modelId: request.generationJob.modelId, estimatedCostMicros: request.generationJob.actualCostMicros ?? 0n });
      } else {
        await commitQuotaOnly(ledger.userId, ledger.requestId, "image");
      }
    }

    const staleBefore = new Date(Date.now() - 15 * 60_000);
    const stale = await prisma.generationJob.findMany({
      where: { kind: "scene_image", status: "running", startedAt: { lt: staleBefore } },
      select: { id: true, modelId: true, reservedCostMicros: true },
      take: 10,
    });
    for (const job of stale) {
      // A provider call may have succeeded before the process died. Never
      // silently retry and incur a second charge.
      const claimed = await prisma.generationJob.updateMany({
        where: { id: job.id, status: "running", startedAt: { lt: staleBefore } },
        data: { status: "reconciliation_required", idempotencyKey: `archived:${job.id}`, errorCode: "worker_interrupted", completedAt: new Date() },
      });
      if (!claimed.count) continue;
      const requests = await prisma.photoRequest.findMany({
        where: { generationJobId: job.id, status: { in: ["queued", "running"] } },
        select: { userId: true, clientRequestId: true },
      });
      await prisma.photoRequest.updateMany({
        where: { generationJobId: job.id, status: { in: ["queued", "running"] } },
        data: { status: "reconciliation_required", errorCode: "worker_interrupted", completedAt: new Date() },
      });
      for (const request of requests) {
        // The primary reservation carries estimated provider cost. Followers
        // have quota-only reservations and can be refunded directly.
        const budget = await prisma.budgetReservation.findUnique({
          where: { reservationKey: `image:${request.userId}:${request.clientRequestId}` },
          select: { id: true },
        });
        if (budget) {
          await recordProviderCostAndReleaseQuota({
            userId: request.userId,
            requestId: request.clientRequestId,
            kind: "image",
            category: "image",
            modelId: job.modelId,
            estimatedCostMicros: job.reservedCostMicros,
          });
        } else {
          await releaseUsage(request.userId, request.clientRequestId, "image");
        }
      }
    }

    const queued = await prisma.generationJob.findFirst({
      where: { kind: "scene_image", status: "queued" },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (queued) await processSceneImageJob(queued.id);
  } finally {
    working = false;
  }
}
