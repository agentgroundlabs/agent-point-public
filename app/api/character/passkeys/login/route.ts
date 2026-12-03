import { NextRequest, NextResponse } from "next/server";
import { generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { z } from "zod";
import { restoreCharacterAccount } from "@/lib/character/auth";
import { characterApiError } from "@/lib/character/http";
import { prisma } from "@/lib/prisma";
import { characterPasskeyOrigin } from "@/lib/character/passkey-origin";

const completionSchema = z.object({ challengeId: z.string().uuid(), response: z.object({ id: z.string(), rawId: z.string(), type: z.literal("public-key"), response: z.record(z.string(), z.unknown()), clientExtensionResults: z.record(z.string(), z.unknown()) }).passthrough() }).strict();

export async function POST(request: NextRequest) {
  const { origin, rpId } = characterPasskeyOrigin(request.nextUrl);
  const options = await generateAuthenticationOptions({ rpID: rpId, userVerification: "required" });
  const challenge = await prisma.passkeyChallenge.create({
    data: { kind: "login", challenge: options.challenge, origin, rpId, expiresAt: new Date(Date.now() + 5 * 60_000) },
  });
  return NextResponse.json({ challengeId: challenge.id, options });
}

export async function PUT(request: NextRequest) {
  try {
    const { origin } = characterPasskeyOrigin(request.nextUrl);
    const parsed = completionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const challenge = await prisma.passkeyChallenge.findFirst({
      where: { id: parsed.data.challengeId, kind: "login", usedAt: null, expiresAt: { gt: new Date() }, origin },
    });
    const credential = await prisma.passkeyCredential.findFirst({
      where: { credentialId: parsed.data.response.id, revokedAt: null, user: { status: "active" } },
    });
    if (!challenge || !credential) return NextResponse.json({ error: "passkey_invalid" }, { status: 401 });
    const verified = await verifyAuthenticationResponse({
      response: parsed.data.response as unknown as AuthenticationResponseJSON,
      expectedChallenge: challenge.challenge,
      expectedOrigin: challenge.origin,
      expectedRPID: challenge.rpId,
      credential: {
        id: credential.credentialId,
        publicKey: new Uint8Array(credential.publicKey),
        counter: Number(credential.counter),
        transports: credential.transports as string[],
      },
      requireUserVerification: true,
    }).catch(() => ({ verified: false as const }));
    if (!verified.verified) return NextResponse.json({ error: "passkey_invalid" }, { status: 401 });
    const consumed = await prisma.passkeyChallenge.updateMany({ where: { id: challenge.id, usedAt: null }, data: { usedAt: new Date() } });
    if (!consumed.count) return NextResponse.json({ error: "challenge_replayed" }, { status: 409 });
    await prisma.passkeyCredential.update({
      where: { id: credential.id },
      data: { counter: BigInt(verified.authenticationInfo.newCounter), lastUsedAt: new Date() },
    });
    await restoreCharacterAccount(credential.userId);
    return NextResponse.json({ restored: true });
  } catch (error) { return characterApiError(error); }
}
