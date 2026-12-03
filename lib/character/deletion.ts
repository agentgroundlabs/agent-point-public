import { ledgerKey } from "@/lib/commerce/wallet";
import { prisma } from "@/lib/prisma";
import { recordCharacterEvent } from "./events";
import { recordTelemetry } from "@/lib/operations/telemetry";

// The log and deletion commit together. No text, summary, hints, or image prompt
// is copied to analytics; ordinary conversation deletion keeps prior usage events.
export async function deleteOwnedConversation(userId: string, conversationId: string, sessionId?: string) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM character_conversations WHERE id = ${conversationId} FOR UPDATE`;
    const conversation = await tx.characterConversation.findFirst({ where: { id: conversationId, userId }, select: {
      id: true, worldVersionId: true, sourceEndpointId: true, replyLeaseExpiresAt: true,
      _count: { select: { messages: true } },
    } });
    if (!conversation) return false;
    if (conversation.replyLeaseExpiresAt && conversation.replyLeaseExpiresAt > new Date()) throw new Error("operations_in_progress");
    const completedTurns = await tx.characterMessage.count({ where: { conversationId, role: "user", turnId: { not: null } } });
    const deliveredPhotos = await tx.photoDelivery.count({ where: { userId, photoRequest: { conversationId } } });
    const jobs = await tx.generationJob.findMany({ where: { userId }, select: { id: true, input: true, outputAssetId: true } });
    const related = jobs.filter(job => job.input && typeof job.input === "object" && !Array.isArray(job.input) && job.input.conversationId === conversationId);
    // PhotoRequest assets also cover modern workers which may not expose a job output.
    const photos = await tx.photoRequest.findMany({ where: { userId, conversationId }, select: { assetId: true } });
    const assets = [...related.flatMap(job => job.outputAssetId ? [job.outputAssetId] : []), ...photos.flatMap(photo => photo.assetId ? [photo.assetId] : [])];
    await recordCharacterEvent({ eventId: `conversation-deleted:${conversationId}`, eventName: "conversation_deleted", userId, sessionId,
      sourceEndpointId: conversation.sourceEndpointId, worldVersionId: conversation.worldVersionId,
      metadata: { conversationId, conversationCount: 1, completedTurns, messageCount: conversation._count.messages, deliveredPhotos },
    }, tx);
    const jobIds = related.map(job => job.id);
    await tx.generationJob.updateMany({ where: { id: { in: jobIds }, status: { in: ["queued", "running"] } }, data: { status: "cancelled", errorCode: "user_deleted", completedAt: new Date() } });
    await tx.generationJob.updateMany({ where: { id: { in: jobIds } }, data: { input: {}, qualityResult: {} } });
    await tx.characterConversation.delete({ where: { id: conversationId } });
    await tx.characterAsset.deleteMany({ where: { id: { in: assets }, ownerUserId: userId } });
    return true;
  });
}

export async function deleteOwnedAccount(userId: string) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM character_users WHERE id = ${userId} FOR UPDATE`;
    const user = await tx.characterUser.findUnique({ where: { id: userId }, select: { trafficClass: true, acquisitionEndpointId: true } });
    if (!user) return false;
    const pending = await tx.photoRequest.count({ where: { userId, status: { in: ["queued", "running"] } } })
      + await tx.characterConversation.count({ where: { userId, replyLeaseExpiresAt: { gt: new Date() } } })
      + await tx.trialUsageLedger.count({ where: { userId, status: "reserved" } });
    if (pending || await tx.productUsage.count({ where: { userId, status: "reserved" } }) || await tx.paymentRefund.count({ where: { order: { userId }, status: { in: ["RESERVED", "UNKNOWN"] } } })) throw new Error("operations_in_progress");
    if (await tx.pointLot.count({ where: { userId, source: "paid", remaining: { gt: 0 } } })) throw new Error("unused_paid_points");
    const conversationCount = await tx.characterConversation.count({ where: { userId } });
    const messageCount = await tx.characterMessage.count({ where: { conversation: { userId } } });
    const completedTurns = await tx.characterEvent.count({ where: { userId, eventName: "turn_completed" } });
    const deliveredPhotos = await tx.characterEvent.count({ where: { userId, eventName: "photo_delivered" } });
    const startedConversations = await tx.characterEvent.count({ where: { userId, eventName: "character_chat_started" } });
    const visitors = await tx.analyticsVisitor.findMany({ where: { userId }, select: { id: true } });
    await tx.analyticsEvent.deleteMany({ where: { OR: [{ userId }, { visitorId: { in: visitors.map(v => v.id) } }] } });
    await tx.analyticsVisitor.deleteMany({ where: { userId } });
    await tx.characterEvent.deleteMany({ where: { userId } });
    await tx.generationJob.updateMany({ where: { userId }, data: { input: {}, qualityResult: {} } });
    for (const usage of await tx.productUsage.findMany({where:{userId},select:{id:true,requestKey:true}})) await tx.productUsage.update({where:{id:usage.id},data:{requestKey:ledgerKey(usage.requestKey)}});
    for (const order of await tx.paymentOrder.findMany({where:{userId},select:{id:true,requestKey:true}})) {await tx.paymentOrder.update({where:{id:order.id},data:{requestKey:ledgerKey(order.requestKey)}});for(const refund of await tx.paymentRefund.findMany({where:{orderId:order.id}})) await tx.paymentRefund.update({where:{id:refund.id},data:{requestKey:ledgerKey(refund.requestKey)}});}
    await tx.characterUser.delete({ where: { id: userId } });
    // This deletion event is unlinked and content-free. Accounting and provider
    // cost records are retained separately with detached user references.
    await recordTelemetry({ dedupeKey: `account-deleted:${crypto.randomUUID()}`, name: "account_deleted", feature: "character", authority: "server",
      trafficClass: user.trafficClass, endpointId: user.acquisitionEndpointId,
      metadata: { conversationCount, messageCount, completedTurns, deliveredPhotos, startedConversations },
    }, tx);
    return true;
  });
}
