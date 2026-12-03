import {conversationBundles} from "@/lib/character/bundle-content";
import { products, PRICE_VERSION, productEnabled } from "@/lib/commerce/catalog";
import { NextRequest, NextResponse } from "next/server";
import { requireCharacterAuth } from "@/lib/character/auth";
import { rewindConversation } from "@/lib/character/chat";
import { characterApiError } from "@/lib/character/http";
import { conversationActionSchema } from "@/lib/character/schemas";
import { prisma } from "@/lib/prisma";
import { listConversationSceneImages } from "@/lib/character/images";
import { deleteOwnedConversation } from "@/lib/character/deletion";
import { requestTelemetryContext } from "@/lib/operations/telemetry";
import { replyHints } from "@/lib/character/reply-suggestions";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCharacterAuth();
    const { id } = await context.params;
    const conversation = await prisma.characterConversation.findFirst({
      where: { id, userId: auth.userId, status: "active" },
      include: {
        worldVersion: { include: { variants: { where: { status: "active" }, take: 1 }, world: true } },
        characterVersion: true,
        messages: { orderBy: { sequence: "asc" } },
      },
    });
    if (!conversation) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const sceneImages = await listConversationSceneImages({ userId: auth.userId, conversationId: conversation.id });
    const pendingPhotos = await prisma.photoRequest.findMany({
      where: { userId: auth.userId, conversationId: conversation.id, status: { in: ["queued", "running"] } },
      select: { id: true, sceneMessageId: true },
    });
    const v = conversation.worldVersion; const variant = v.variants[0];
    const reference = conversation.characterVersion.canonicalAssetId ? await prisma.characterAsset.findUnique({ where: { id: conversation.characterVersion.canonicalAssetId }, select: { promptVersion: true } }) : null;
    const photoProduct = reference?.promptVersion.includes("illustration") ? "scene_illustration" : "scene_photo";
    const display = { characterVersionId: conversation.characterVersionId, photoProduct, photoPrice: products[photoProduct].points, photoAvailable: productEnabled(photoProduct), priceVersion: PRICE_VERSION, worldId: v.worldId, familyKey: v.world.familyKey, worldVersionId: v.id, title: v.title, hook: v.hook,
      firstLine: variant?.firstLine ?? v.firstScene, firstScene: v.firstScene, premise: v.premise, playerRole: v.playerRole, firstChoices: v.firstChoices,
      characterName: conversation.characterVersion.name, variantId: variant?.id ?? null,
      cardAssetId: variant?.cardAssetId ?? conversation.characterVersion.canonicalAssetId,
      introAssetId: conversation.characterVersion.canonicalAssetId ?? variant?.cardAssetId, tags: v.tags };
    return NextResponse.json({ conversation, display, sceneImages, pendingPhotos, bundles:await conversationBundles(auth.userId,conversation.id), replySuggestions: replyHints(conversation.messages) });
  } catch (error) {
    return characterApiError(error);
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCharacterAuth();
    const parsed = conversationActionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const { id } = await context.params;
    const conversation = await rewindConversation({
      userId: auth.userId,
      conversationId: id,
      clientRequestId: parsed.data.clientRequestId,
    });
    return NextResponse.json({ conversation }, { status: 201 });
  } catch (error) {
    return characterApiError(error);
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCharacterAuth();
    const { id } = await context.params;
    const visit = await requestTelemetryContext(request, auth.user.acquisitionEndpointId ?? undefined);
    const deleted = await deleteOwnedConversation(auth.userId, id, visit.sessionId ?? undefined);
    if (!deleted) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return characterApiError(error);
  }
}
