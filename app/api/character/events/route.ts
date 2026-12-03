import { clientEventTime } from "@/lib/growth/taxonomy";
import { requestTelemetryContext } from "@/lib/operations/telemetry";
import { NextRequest, NextResponse } from "next/server";
import { requireCharacterAccount } from "@/lib/character/auth";
import { recordCharacterEvent } from "@/lib/character/events";
import { characterApiError } from "@/lib/character/http";
import { pilotClientEventSchema } from "@/lib/character/schemas";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireCharacterAccount();
    const parsed = pilotClientEventSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    let occurredAt: Date;
    try { occurredAt = clientEventTime(parsed.data.occurredAt); } catch { return NextResponse.json({ error: "invalid_event_time" }, { status: 400 }); }
    const context = await requestTelemetryContext(request, auth.acquisitionEndpointId);
    await recordCharacterEvent({
      authority: "client",
      eventId: parsed.data.eventId,
      occurredAt,
      eventName: parsed.data.eventName,
      userId: auth.userId,
      sessionId: context.sessionId,
      sourceEndpointId: auth.acquisitionEndpointId,
      worldId: parsed.data.worldId,
      worldVersionId: parsed.data.worldVersionId,
      variantId: parsed.data.variantId,
      metadata: parsed.data.metadata,
    });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return characterApiError(error);
  }
}
