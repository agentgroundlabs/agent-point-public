import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { createConversation } from "../lib/character/chat";
import { getSurveys, updateSurvey } from "../lib/character/surveys";
import { surveyActionSchema, surveyEligible } from "../lib/character/survey-contract";
import { summarizeIntentSurveys } from "../lib/character/survey-report";

test("survey contract rejects personal text, early exposure and mixed questions", () => {
  assert.equal(surveyEligible("chat_20", 20, 0), false);
  assert.equal(surveyEligible("chat_20", 21, 0), true);
  assert.equal(surveyEligible("photo_3", 1, 2), false);
  assert.equal(surveyEligible("photo_3", 1, 3), true);
  const input = { requestId: crypto.randomUUID(), kind: "chat_20", action: "answer", expectedRevision: 1, chatOption: "immersive_50" };
  assert.equal(surveyActionSchema.safeParse(input).success, true);
  for (const patch of [{ content: "private" }, { photoOption: "paid_more" }, { chatOption: "custom" }, { action: "shown" }]) assert.equal(surveyActionSchema.safeParse({ ...input, ...patch }).success, false);
});

test("survey exposure, retry, change/unselect, dismissal, photo delivery and ownership are atomic", async () => {
  assert.ok(process.env.POINT_DATABASE_URL?.includes("127.0.0.1:55432"), "requires isolated test database");
  const endpoint = await prisma.endpoint.findFirstOrThrow({ where: { kind: "venue" } });
  const world = await prisma.characterWorldVersion.findFirstOrThrow({ where: { status: "active", world: { status: "active", familyKey: "bookshop-time-letter" } } });
  const user = await prisma.characterUser.create({ data: { trafficClass: "test" } });
  const other = await prisma.characterUser.create({ data: { trafficClass: "test" } });
  try {
    const conversation = await createConversation({ userId: user.id, sourceEndpointId: endpoint.id, worldVersionId: world.id, clientRequestId: crypto.randomUUID() });
    const act = (action: "shown" | "answer" | "dismiss", revision: number, extra = {}) => ({ requestId: crypto.randomUUID(), kind: "chat_20" as const, action, expectedRevision: revision, ...extra });
    const state = async () => (await getSurveys(user.id, conversation.id)).find(s => s.kind === "chat_20")!;
    await assert.rejects(() => updateSurvey(user.id, conversation.id, act("shown", 0)), /not_eligible/);
    for (let turn = 0; turn < 20; turn++) await prisma.characterMessage.createMany({ data: [
      { conversationId: conversation.id, sequence: 2 + turn * 2, role: "user", content: "synthetic", turnId: `test-${turn}` },
      { conversationId: conversation.id, sequence: 3 + turn * 2, role: "assistant", content: "synthetic", turnId: `test-${turn}` },
    ] });
    assert.equal((await state()).eligible, false);
    await prisma.characterMessage.createMany({ data: [
      { conversationId: conversation.id, sequence: 42, role: "user", content: "synthetic", turnId: "test-21" },
      { conversationId: conversation.id, sequence: 43, role: "assistant", content: "synthetic", turnId: "test-21" },
    ] });
    const shown = act("shown", 0);
    const concurrent = await Promise.all([updateSurvey(user.id, conversation.id, shown), updateSurvey(user.id, conversation.id, shown)]);
    assert.equal(concurrent[0].revision, 1); assert.equal(concurrent[1].revision, 1);
    await updateSurvey(user.id, conversation.id, act("answer", 1, { chatOption: "immersive_50" }));
    await assert.rejects(() => updateSurvey(user.id, conversation.id, act("answer", 1, { chatOption: "free_only" })), /conflict/);
    await updateSurvey(user.id, conversation.id, act("answer", 2, { chatOption: "bundle_350" }));
    await updateSurvey(user.id, conversation.id, act("answer", 3, { chatOption: null }));
    assert.equal((await state()).chatOption, null);
    await updateSurvey(user.id, conversation.id, act("dismiss", 4));
    assert.equal((await state()).dismissed, true);
    await assert.rejects(() => getSurveys(other.id, conversation.id), /not_found/);
    const fresh = await createConversation({ userId: user.id, sourceEndpointId: endpoint.id, worldVersionId: world.id, clientRequestId: crypto.randomUUID() });
    assert.equal((await getSurveys(user.id, fresh.id))[0].shown, false);
    const scene = await prisma.characterMessage.findFirstOrThrow({ where: { conversationId: conversation.id, role: "assistant" } });
    for (let i = 0; i < 3; i++) {
      const asset = await prisma.characterAsset.create({ data: { ownerUserId: user.id, kind: "scene", visibility: "private", mimeType: "image/png", data: Buffer.from("test"), sha256: crypto.randomUUID(), width: 1, height: 1, sizeBytes: 4, modelId: "mock", promptVersion: "test" } });
      await prisma.photoRequest.create({ data: { userId: user.id, conversationId: conversation.id, characterVersionId: conversation.characterVersionId, sceneMessageId: scene.id, clientRequestId: crypto.randomUUID(), quotaDate: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }), requestKind: "button", status: "succeeded", sceneDefinition: {}, assetId: asset.id,
        ...(i < 2 ? { delivery: { create: { userId: user.id, assetId: asset.id } } } : {}) } });
    }
    assert.equal((await getSurveys(user.id, conversation.id)).find(s => s.kind === "photo_3")!.eligible, false);
    const undelivered = await prisma.photoRequest.findFirstOrThrow({ where: { userId: user.id, delivery: { is: null } } });
    await prisma.photoDelivery.create({ data: { photoRequestId: undelivered.id, userId: user.id, assetId: undelivered.assetId! } });
    let photo = await updateSurvey(user.id, conversation.id, { ...act("shown", 0), kind: "photo_3" });
    photo = await updateSurvey(user.id, conversation.id, { ...act("answer", photo.revision), kind: "photo_3", photoOption: "lower_price" });
    photo = await updateSurvey(user.id, conversation.id, { ...act("answer", photo.revision), kind: "photo_3", chatOption: "free_only" });
    assert.equal(photo.photoOption, "lower_price");
    const events = await prisma.characterEvent.findMany({ where: { userId: user.id, eventName: { startsWith: "intent_survey_" } } });
    const report = summarizeIntentSurveys(events);
    assert.equal(report.chat_20.shown, 1); assert.deepEqual(report.chat_20.chat, {});
    assert.equal(report.chat_20.unanswered, 1); assert.equal(report.chat_20.dismissed, 1);
    assert.equal(report.photo_3.complete, 1); assert.equal(report.photo_3.chat.free_only, 1); assert.equal(report.photo_3.photo.lower_price, 1);
    assert.ok(events.every(e => !JSON.stringify(e.metadata).includes("synthetic")));
  } finally {
    await prisma.analyticsEvent.deleteMany({ where: { userId: { in: [user.id, other.id] } } });
    await prisma.characterUser.deleteMany({ where: { id: { in: [user.id, other.id] } } });
  }
});
