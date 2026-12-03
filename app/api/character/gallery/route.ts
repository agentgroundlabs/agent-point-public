import { NextResponse } from "next/server";
import { requireCharacterAuth } from "@/lib/character/auth";
import { characterApiError } from "@/lib/character/http";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const auth = await requireCharacterAuth();
    const deliveries = await prisma.photoDelivery.findMany({
      where: { userId: auth.userId, asset: { status: "active" } },
      select: {
        id: true, assetId: true, deliveredAt: true,
        photoRequest: { select: { characterVersion: { select: { name: true } }, sceneMessageId: true } },
      },
      orderBy: { deliveredAt: "desc" }, take: 100,
    });
    return NextResponse.json({
      photos: deliveries.map((item) => ({
        id: item.id,
        assetUrl: `/api/character/assets/${item.assetId}`,
        characterName: item.photoRequest.characterVersion.name,
        sceneMessageId: item.photoRequest.sceneMessageId,
        deliveredAt: item.deliveredAt,
      })),
    }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return characterApiError(error); }
}
