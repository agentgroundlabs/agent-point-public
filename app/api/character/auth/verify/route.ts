import { newTrafficClass } from "@/lib/growth/traffic";
import { resolveVenueEndpoint } from "@/lib/endpoint";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createCharacterSession } from "@/lib/character/auth";
import { canonicalAuthMessage, randomToken, safeHashEqual, sha256, verifyBrowserSignature } from "@/lib/character/crypto";
import { recordCharacterEvent } from "@/lib/character/events";
import { authVerifyRequestSchema } from "@/lib/character/schemas";

export async function POST(request: NextRequest) {
  const parsed = authVerifyRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const challenge = await prisma.authChallenge.findUnique({ where: { id: parsed.data.challengeId } });
  if (
    !challenge ||
    challenge.usedAt ||
    challenge.expiresAt <= new Date() ||
    challenge.origin !== request.nextUrl.origin ||
    !safeHashEqual(challenge.nonceHash, sha256(parsed.data.nonce)) ||
    (challenge.browserKeyId && challenge.browserKeyId !== parsed.data.browserKeyId)
  ) {
    return NextResponse.json({ error: "challenge_invalid" }, { status: 401 });
  }

  const existing = parsed.data.browserKeyId
    ? await prisma.browserKey.findFirst({
        where: { id: parsed.data.browserKeyId, status: "active", user: { status: "active" } },
      })
    : null;
  const publicKeyJwk = existing?.publicKeyJwk ?? parsed.data.publicKeyJwk;
  if (!publicKeyJwk) return NextResponse.json({ error: "public_key_required" }, { status: 400 });

  const verified = await verifyBrowserSignature({
    publicKeyJwk: publicKeyJwk as JsonWebKey,
    signature: parsed.data.signature,
    message: canonicalAuthMessage({
      challengeId: challenge.id,
      nonce: parsed.data.nonce,
      purpose: challenge.purpose,
      origin: challenge.origin,
    }),
  }).catch(() => false);
  if (!verified) return NextResponse.json({ error: "signature_invalid" }, { status: 401 });

  const consumed = await prisma.authChallenge.updateMany({
    where: { id: challenge.id, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (consumed.count !== 1) return NextResponse.json({ error: "challenge_replayed" }, { status: 409 });

  const endpoint = !existing && parsed.data.publicId
    ? await resolveVenueEndpoint(parsed.data.publicId)
    : null;
  if (!existing && !endpoint) return NextResponse.json({ error: "endpoint_not_found" }, { status: 404 });

  const browserKey = existing ??
    (await prisma.browserKey.create({
      data: {
        publicKeyJwk: publicKeyJwk as object,
        user: {
          create: {
            userHandle: randomToken(32),
            displayAlias: `POINT 손님 ${randomToken(3).toUpperCase()}`,
            acquisitionEndpointId: endpoint?.id,
            acquisitionCampaign: parsed.data.campaign,
            trafficClass: await newTrafficClass(/qa|test|smoke/i.test(parsed.data.campaign ?? ""), /headless|bot|crawler/i.test(request.headers.get("user-agent") ?? "")),
          },
        },
      },
    }));
  const expiresAt = await createCharacterSession(browserKey.id);
  await recordCharacterEvent({
    eventName: existing ? "browser_activated" : "guest_created",
    userId: browserKey.userId,
    sourceEndpointId: endpoint?.id,
    metadata: existing ? {} : { source: "endpoint" },
  });

  return NextResponse.json({ browserKeyId: browserKey.id, expiresAt: expiresAt.toISOString() });
}
