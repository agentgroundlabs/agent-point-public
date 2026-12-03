import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { randomToken, sha256 } from "@/lib/character/crypto";
import { authChallengeRequestSchema } from "@/lib/character/schemas";

export async function POST(request: NextRequest) {
  const parsed = authChallengeRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const browserKey = parsed.data.browserKeyId
    ? await prisma.browserKey.findFirst({
        where: { id: parsed.data.browserKeyId, status: "active", user: { status: "active" } },
        select: { id: true },
      })
    : null;
  if (parsed.data.browserKeyId && !browserKey) {
    return NextResponse.json({ error: "browser_key_not_found" }, { status: 404 });
  }

  const nonce = randomToken();
  const purpose = "character_session";
  const origin = request.nextUrl.origin;
  const challenge = await prisma.authChallenge.create({
    data: {
      browserKeyId: browserKey?.id,
      nonceHash: sha256(nonce),
      purpose,
      origin,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    },
    select: { id: true },
  });

  return NextResponse.json({ challengeId: challenge.id, nonce, purpose, origin });
}
