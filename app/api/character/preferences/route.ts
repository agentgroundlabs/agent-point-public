import { requestTelemetryContext } from "@/lib/operations/telemetry";
import { NextRequest, NextResponse } from "next/server";
import { requireCharacterAuth } from "@/lib/character/auth";
import { recordCharacterEvent } from "@/lib/character/events";
import { characterApiError } from "@/lib/character/http";
import { preferenceRequestSchema } from "@/lib/character/schemas";
import { prisma } from "@/lib/prisma";

const CONSENT_VERSION = "character-personalization-v1";

export async function GET() {
  try {
    const auth = await requireCharacterAuth();
    const profile = await prisma.tasteProfile.findUnique({ where: { userId: auth.userId } });
    return NextResponse.json({ preferences: profile?.profile ?? {} });
  } catch (error) {
    return characterApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireCharacterAuth();
    const parsed = preferenceRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const prior = await prisma.tasteProfile.findUnique({ where: { userId: auth.userId } });
    const priorProfile = prior?.profile && typeof prior.profile === "object" && !Array.isArray(prior.profile)
      ? prior.profile as Record<string, unknown>
      : {};
    const profile = await prisma.tasteProfile.upsert({
      where: { userId: auth.userId },
      create: { userId: auth.userId, consentVersion: CONSENT_VERSION, profile: parsed.data, confidence: 1 },
      update: { consentVersion: CONSENT_VERSION, profile: { ...priorProfile, ...parsed.data }, confidence: 1 },
    });
    await prisma.characterUser.update({
      where: { id: auth.userId },
      data: { personalizationEnabled: true, personalizationConsentVersion: CONSENT_VERSION },
    });
    const context = await requestTelemetryContext(request, auth.user.acquisitionEndpointId ?? undefined);
    await recordCharacterEvent({ eventName: "personalization_changed", userId: auth.userId, sessionId: context.sessionId, metadata: {} });
    return NextResponse.json({ preferences: profile.profile });
  } catch (error) {
    return characterApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireCharacterAuth();
    await prisma.$transaction([
      prisma.tasteProfile.deleteMany({ where: { userId: auth.userId } }),
      prisma.characterUser.update({
        where: { id: auth.userId },
        data: { personalizationEnabled: false, personalizationConsentVersion: null },
      }),
    ]);
    const context = await requestTelemetryContext(request, auth.user.acquisitionEndpointId ?? undefined);
    await recordCharacterEvent({ eventName: "personalization_changed", userId: auth.userId, sessionId: context.sessionId, metadata: {} });
    return NextResponse.json({ preferences: {} });
  } catch (error) {
    return characterApiError(error);
  }
}
