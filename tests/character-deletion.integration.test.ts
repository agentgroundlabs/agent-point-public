import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { createConversation } from "../lib/character/chat";
import { deleteOwnedConversation, deleteOwnedAccount } from "../lib/character/deletion";
import { recordCharacterEvent } from "../lib/character/events";
import { eventNameSchema, metadataSchema, isValueEvent, telemetrySchema } from "../lib/growth/taxonomy";

test("deletion metadata is numeric only and cannot be forged by the client or counted as engagement", () => {
  for (const name of ["conversation_deleted", "account_deleted"]) {
    assert.equal(eventNameSchema.safeParse(name).success, true);
    assert.equal(isValueEvent({ name, authority: "server", feature: "character" }), false);
    assert.equal(telemetrySchema.safeParse({ eventId: crypto.randomUUID(), sessionId: crypto.randomUUID(), publicId: "ep_1234567890", name, feature: "character", metadata: {} }).success, false);
  }
  assert.equal(metadataSchema.safeParse({ messageCount: 3, completedTurns: 1, deliveredPhotos: 1, conversationCount: 1 }).success, true);
  assert.equal(metadataSchema.safeParse({ messageCount: 3, content: "private text" }).success, false);
});

test("owned deletion is atomic/idempotent, preserves usage and cost, and account deletion keeps an unlinked summary", async () => {
  assert.ok(process.env.POINT_DATABASE_URL?.includes("127.0.0.1:55432"), "isolated database required");
  const endpoint = await prisma.endpoint.findFirstOrThrow({ where: { kind: "venue" } });
  const world = await prisma.characterWorldVersion.findFirstOrThrow({ where: { status: "active", world: { familyKey: "room-203-unbooked" } } });
  const user = await prisma.characterUser.create({ data: { trafficClass: "test", acquisitionEndpointId: endpoint.id } });
  const other = await prisma.characterUser.create({ data: { trafficClass: "test" } });
  const started = new Date(); const requestId = crypto.randomUUID();
  let accountEventId: string | undefined;
  try {
    const c = await createConversation({ userId: user.id, sourceEndpointId: endpoint.id, worldVersionId: world.id, clientRequestId: crypto.randomUUID() });
    await prisma.characterMessage.createMany({ data: [
      { conversationId: c.id, sequence: 2, role: "user", content: "DO_NOT_LOG_PRIVATE_TEXT", turnId: "synthetic", requestId },
      { conversationId: c.id, sequence: 3, role: "assistant", content: "DO_NOT_LOG_PRIVATE_REPLY", turnId: "synthetic", replySuggestions: ["PRIVATE_HINT_A", "PRIVATE_HINT_B"] },
    ] });
    const firstMessage = await prisma.characterMessage.findFirstOrThrow({ where: { conversationId: c.id }, orderBy: { sequence: "asc" } });
    const asset = await prisma.characterAsset.create({ data: { ownerUserId: user.id, kind: "scene", visibility: "private", mimeType: "image/png", data: Buffer.from("private"), sha256: crypto.randomUUID(), width: 1, height: 1, sizeBytes: 7, modelId: "synthetic", promptVersion: "synthetic" } });
    await prisma.photoRequest.create({ data: { userId: user.id, conversationId: c.id, characterVersionId: c.characterVersionId, sceneMessageId: firstMessage.id, clientRequestId: crypto.randomUUID(), quotaDate: "2026-10-06", requestKind: "button", status: "succeeded", sceneDefinition: { private: "DO_NOT_LOG_PRIVATE_PROMPT" }, assetId: asset.id, delivery: { create: { userId: user.id, assetId: asset.id } } } });
    await prisma.apiUsage.create({ data: { userId: user.id, requestId, category: "conversation", modelId: "synthetic", estimatedCostMicros: 123n, rateVersion: "synthetic" } });
    for (const eventName of ["character_chat_started", "turn_completed", "photo_delivered"]) await recordCharacterEvent({ eventName, userId: user.id, sourceEndpointId: endpoint.id, worldVersionId: world.id, metadata: { conversationId: c.id } });
    assert.equal(await deleteOwnedConversation(other.id, c.id), false);
    assert.equal(await prisma.analyticsEvent.count({ where: { userId: user.id, name: "conversation_deleted" } }), 0);
    await prisma.characterConversation.update({ where: { id: c.id }, data: { replyLeaseExpiresAt: new Date(Date.now() + 30000) } });
    await assert.rejects(() => deleteOwnedConversation(user.id, c.id), /operations_in_progress/);
    assert.equal(await prisma.characterConversation.count({ where: { id: c.id } }), 1);
    await prisma.characterConversation.update({ where: { id: c.id }, data: { replyLeaseExpiresAt: null } });
    const attempts = await Promise.all([deleteOwnedConversation(user.id, c.id), deleteOwnedConversation(user.id, c.id)]);
    assert.deepEqual(attempts.sort(), [false, true]);
    assert.equal(await prisma.characterMessage.count({ where: { conversationId: c.id } }), 0);
    assert.equal(await prisma.characterAsset.count({ where: { id: asset.id } }), 0);
    const logs = await prisma.analyticsEvent.findMany({ where: { userId: user.id } });
    const deleted = logs.filter(e => e.name === "conversation_deleted"); assert.equal(deleted.length, 1);
    assert.deepEqual(deleted[0].metadata, { conversationId: c.id, conversationCount: 1, completedTurns: 1, messageCount: 3, deliveredPhotos: 1 });
    assert.equal(deleted[0].trafficClass, "test");
    assert.equal(logs.filter(e => e.name === "turn_completed").length, 1);
    assert.ok(!JSON.stringify(logs).includes("PRIVATE"));
    assert.equal((await prisma.apiUsage.findUniqueOrThrow({ where: { requestId } })).estimatedCostMicros, 123n);
    assert.equal(await deleteOwnedAccount(user.id), true);
    assert.equal(await deleteOwnedAccount(user.id), false);
    assert.equal(await prisma.analyticsEvent.count({ where: { userId: user.id } }), 0);
    assert.equal(await prisma.characterEvent.count({ where: { userId: user.id } }), 0);
    const unlinked = await prisma.analyticsEvent.findFirstOrThrow({ where: { name: "account_deleted", createdAt: { gte: started }, trafficClass: "test" }, orderBy: { createdAt: "desc" } }); accountEventId = unlinked.id;
    assert.deepEqual(unlinked.metadata, { conversationCount: 0, messageCount: 0, completedTurns: 1, deliveredPhotos: 1, startedConversations: 1 });
    for (const field of ["userId", "visitorId", "sessionId", "requestId"] as const) assert.equal(unlinked[field], null);
    assert.ok(!JSON.stringify(unlinked).includes(user.id)); assert.ok(!JSON.stringify(unlinked).includes(c.id));
    const retainedCost = await prisma.apiUsage.findUniqueOrThrow({ where: { requestId } }); assert.equal(retainedCost.userId, null); assert.equal(retainedCost.estimatedCostMicros, 123n);
  } finally {
    await prisma.analyticsEvent.deleteMany({ where: { OR: [{ userId: { in: [user.id, other.id] } }, ...(accountEventId ? [{ id: accountEventId }] : [])] } });
    await prisma.apiUsage.deleteMany({ where: { requestId } });
    await prisma.characterUser.deleteMany({ where: { id: { in: [user.id, other.id] } } });
  }
});
