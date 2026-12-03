import { NextRequest, NextResponse } from "next/server";
import { requireCharacterAuth } from "@/lib/character/auth";
import { characterApiError } from "@/lib/character/http";
import { prisma } from "@/lib/prisma";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCharacterAuth();
    const { id } = await context.params;
    const photoRequest = await prisma.photoRequest.findFirst({
      where: { id, userId: auth.userId },
      select: { id: true, status: true, source: true, assetId: true, errorCode: true, createdAt: true, completedAt: true },
    });
    if (!photoRequest) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json({
      ...photoRequest,
      assetUrl: photoRequest.assetId ? `/api/character/assets/${photoRequest.assetId}` : null,
    });
  } catch (error) {
    return characterApiError(error);
  }
}
