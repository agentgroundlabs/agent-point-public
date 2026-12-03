import { recordServerOutcome } from "@/lib/operations/telemetry";
import { after, NextRequest, NextResponse } from "next/server";
import { requireCharacterAccount } from "@/lib/character/auth";
import { characterApiError } from "@/lib/character/http";
import { enqueueSceneImage, processSceneImageJob } from "@/lib/character/images";
import { recordCharacterEvent } from "@/lib/character/events";
import { imageRequestSchema } from "@/lib/character/schemas";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireCharacterAccount();
    const parsed = imageRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    request.headers.set("x-point-request-id", parsed.data.clientRequestId);
    await recordServerOutcome(request, "photo", "requested", auth.acquisitionEndpointId);
    const photoRequest = await enqueueSceneImage({ userId: auth.userId, ...parsed.data });
    await recordCharacterEvent({
      eventId: parsed.data.clientRequestId,
      eventName: "photo_requested",
      userId: auth.userId,
      sourceEndpointId: auth.acquisitionEndpointId,
      requestId: parsed.data.clientRequestId,
      metadata: { source: photoRequest.source ?? "new_generation", photoRequestId: photoRequest.id },
    });
    if (photoRequest.generationJobId && photoRequest.status === "queued") {
      after(() => processSceneImageJob(photoRequest.generationJobId!));
    }
    return NextResponse.json({
      requestId: photoRequest.id,
      jobId: photoRequest.generationJobId,
      status: photoRequest.status,
      source: photoRequest.source,
      assetUrl: photoRequest.assetId ? `/api/character/assets/${photoRequest.assetId}` : null,
    }, { status: photoRequest.status === "succeeded" ? 200 : 202 });
  } catch (error) {
    const response = characterApiError(error);
    const body = await response.clone().json();
    await recordServerOutcome(request, "photo", /quota|budget/.test(body.error) ? "limit" : "failed", undefined, body.error).catch(() => undefined);
    return response;
  }
}
