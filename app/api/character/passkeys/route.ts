import { NextRequest, NextResponse } from "next/server";
import { generateRegistrationOptions, verifyRegistrationResponse } from "@simplewebauthn/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { z } from "zod";
import { requireCharacterAuth } from "@/lib/character/auth";
import { characterApiError } from "@/lib/character/http";
import { prisma } from "@/lib/prisma";
import { characterPasskeyOrigin } from "@/lib/character/passkey-origin";

const completionSchema = z.object({ challengeId: z.string().uuid(), response: z.object({ id: z.string(), rawId: z.string(), type: z.literal("public-key"), response: z.record(z.string(), z.unknown()), clientExtensionResults: z.record(z.string(), z.unknown()) }).passthrough() }).strict();

export async function POST(request: NextRequest) {
  try {
    const auth = await requireCharacterAuth();
    const { origin, rpId } = characterPasskeyOrigin(request.nextUrl);
    const existing = await prisma.passkeyCredential.findMany({
      where: { userId: auth.userId, revokedAt: null }, select: { credentialId: true, transports: true },
    });
    const options = await generateRegistrationOptions({
      rpName: "POINT",
      rpID: rpId,
      userID: new TextEncoder().encode(auth.user.userHandle ?? auth.userId),
      userName: auth.user.displayAlias ?? "POINT 손님",
      userDisplayName: auth.user.displayAlias ?? "POINT 손님",
      attestationType: "none",
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      excludeCredentials: existing.map((item) => ({ id: item.credentialId, transports: item.transports as string[] })),
    });
    const challenge = await prisma.passkeyChallenge.create({
      data: { userId: auth.userId, kind: "register", challenge: options.challenge, origin, rpId, expiresAt: new Date(Date.now() + 5 * 60_000) },
    });
    return NextResponse.json({ challengeId: challenge.id, options });
  } catch (error) { return characterApiError(error); }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireCharacterAuth();
    const { origin } = characterPasskeyOrigin(request.nextUrl);
    const parsed = completionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const challenge = await prisma.passkeyChallenge.findFirst({
      where: { id: parsed.data.challengeId, userId: auth.userId, kind: "register", usedAt: null, expiresAt: { gt: new Date() }, origin },
    });
    if (!challenge) return NextResponse.json({ error: "challenge_invalid" }, { status: 401 });
    const verified = await verifyRegistrationResponse({
      response: parsed.data.response as unknown as RegistrationResponseJSON,
      expectedChallenge: challenge.challenge,
      expectedOrigin: challenge.origin,
      expectedRPID: challenge.rpId,
      requireUserVerification: true,
    }).catch(() => ({ verified: false as const }));
    if (!verified.verified) return NextResponse.json({ error: "passkey_invalid" }, { status: 401 });
    const consumed = await prisma.passkeyChallenge.updateMany({ where: { id: challenge.id, usedAt: null }, data: { usedAt: new Date() } });
    if (!consumed.count) return NextResponse.json({ error: "challenge_replayed" }, { status: 409 });
    await prisma.passkeyCredential.create({
      data: {
        userId: auth.userId,
        credentialId: verified.registrationInfo.credential.id,
        publicKey: Buffer.from(verified.registrationInfo.credential.publicKey),
        counter: BigInt(verified.registrationInfo.credential.counter),
        transports: parsed.data.response.response && typeof parsed.data.response.response === "object"
          ? ((parsed.data.response.response as Record<string, unknown>).transports as string[] | undefined) ?? [] : [],
        deviceType: verified.registrationInfo.credentialDeviceType,
        backedUp: verified.registrationInfo.credentialBackedUp,
      },
    });
    return NextResponse.json({ registered: true });
  } catch (error) { return characterApiError(error); }
}
