import { NextRequest, NextResponse } from "next/server";
import { requireCharacterAuth } from "@/lib/character/auth";
import { characterApiError } from "@/lib/character/http";
import { prisma } from "@/lib/prisma";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCharacterAuth();
    const { id } = await context.params;
    const job = await prisma.generationJob.findFirst({
      where: { id, userId: auth.userId },
      select: { id: true, status: true, outputAssetId: true, errorCode: true, createdAt: true, completedAt: true },
    });
    if (!job) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json({ ...job, assetUrl: job.outputAssetId ? `/api/character/assets/${job.outputAssetId}` : null });
  } catch (error) {
    return characterApiError(error);
  }
}
