import { after, NextRequest, NextResponse } from "next/server";
import { getCharacterAuth } from "@/lib/character/auth";
import { prisma } from "@/lib/prisma";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await getCharacterAuth();
  const asset = await prisma.characterAsset.findFirst({
    where: {
      id,
      status: "active",
      kind: {not:"user_upload"},
      OR: [
        { visibility: "public" },
        { visibility: "private", ownerUserId: auth?.userId ?? "__none__" },
        { visibility: "shared", deliveries: { some: { userId: auth?.userId ?? "__none__" } } },
      ],
    },
  });
  if (!asset) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (asset.visibility === "shared" && auth) {
    after(() => prisma.photoDelivery.updateMany({
      where: { userId: auth.userId, assetId: asset.id, firstViewedAt: null },
      data: { firstViewedAt: new Date() },
    }));
  }
  const bytes = asset.data.buffer.slice(
    asset.data.byteOffset,
    asset.data.byteOffset + asset.data.byteLength,
  ) as ArrayBuffer;
  return new NextResponse(bytes, {
    headers: {
      "content-type": asset.mimeType,
      "content-length": String(asset.sizeBytes),
      "cache-control": asset.visibility === "public" ? "public, max-age=86400" : "private, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}
