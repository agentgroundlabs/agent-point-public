import { requestTelemetryContext } from "@/lib/operations/telemetry";
import { NextRequest, NextResponse } from "next/server";
import { requireCharacterAccount } from "@/lib/character/auth";
import { createConversation } from "@/lib/character/chat";
import { recordCharacterEvent } from "@/lib/character/events";
import { characterApiError } from "@/lib/character/http";
import { createConversationSchema } from "@/lib/character/schemas";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireCharacterAccount();
    const context = await requestTelemetryContext(request, auth.acquisitionEndpointId);
    const conversations = await prisma.characterConversation.findMany({
      where: { userId: auth.userId, status: "active" },
      include: {
        worldVersion: {
          include: { variants: { where: { status: "active" }, orderBy: { key: "asc" }, take: 1 } },
        },
        characterVersion: true,
      },
      orderBy: { lastMessageAt: "desc" },
      take: 3,
    });
    if (conversations.length && conversations[0].createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }) !== new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" })) {
      await recordCharacterEvent({
        eventId: `return:${auth.userId}:${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" })}`,
        eventName: "character_returned",
        userId: auth.userId,
        sessionId: context.sessionId,
        sourceEndpointId: auth.acquisitionEndpointId,
        worldVersionId: conversations[0].worldVersionId,
        metadata: { source: "return" },
      });
    }
    return NextResponse.json({
      conversations: conversations.map((conversation) => ({
        id: conversation.id,
        worldVersionId: conversation.worldVersionId,
        summary: conversation.summary,
        relationship: conversation.relationship,
        sceneIndex: conversation.sceneIndex,
        lastMessageAt: conversation.lastMessageAt,
        worldVersion: { title: conversation.worldVersion.title },
        characterVersion: { name: conversation.characterVersion.name },
        cardAssetId: conversation.worldVersion.variants[0]?.cardAssetId ?? null,
      })),
    });
  } catch (error) {
    return characterApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireCharacterAccount();
    const context = await requestTelemetryContext(request, auth.acquisitionEndpointId);
    const parsed = createConversationSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const conversation = await createConversation({
      userId: auth.userId,
      sourceEndpointId: auth.acquisitionEndpointId,
      ...parsed.data,
    });
    await recordCharacterEvent({
      eventId: `world-open:${auth.userId}:${parsed.data.clientRequestId}`,
      eventName: "world_open",
      sessionId: context.sessionId,
      userId: auth.userId,
      sourceEndpointId: auth.acquisitionEndpointId,
      worldVersionId: parsed.data.worldVersionId,
    });
    await recordCharacterEvent({
      eventId: `chat-start:${auth.userId}:${parsed.data.clientRequestId}`,
      eventName: "character_chat_started",
      sessionId: context.sessionId,
      userId: auth.userId,
      sourceEndpointId: auth.acquisitionEndpointId,
      worldVersionId: parsed.data.worldVersionId,
    });
    return NextResponse.json({ conversation }, { status: 201 });
  } catch (error) {
    return characterApiError(error);
  }
}
