import { recordServerOutcome } from "@/lib/operations/telemetry";
import { NextRequest, NextResponse } from "next/server";
import { requireCharacterAccount } from "@/lib/character/auth";
import { sendCharacterMessage } from "@/lib/character/chat";
import { characterApiError } from "@/lib/character/http";
import { messageRequestSchema } from "@/lib/character/schemas";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCharacterAccount();
    const parsed = messageRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const { id } = await context.params;
    request.headers.set("x-point-request-id", parsed.data.clientRequestId);
    await recordServerOutcome(request, "character", "requested", auth.acquisitionEndpointId);
    const input = {
      userId: auth.userId,
      conversationId: id,
      ...parsed.data,
    };
    if (request.headers.get("accept")?.includes("text/event-stream")) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const send = (value: unknown) => {
            try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(value)}\n\n`)); } catch { /* Client left; the model call may still complete. */ }
          };
          send({ type: "started" });
          void (async () => {
            try {
              let firstTokenRecorded = false;
              const result = await sendCharacterMessage({
                ...input,
                onReplyText: (reply) => {
                  if (!firstTokenRecorded && reply) { firstTokenRecorded = true; void recordServerOutcome(request, "character", "first_token", auth.acquisitionEndpointId).catch(() => undefined); }
                  send({ type: "partial", reply });
                },
                onReplyReset: () => send({ type: "reset" }),
              });
              await recordServerOutcome(request, "character", "succeeded", auth.acquisitionEndpointId).catch(() => undefined);
              send({ type: "done", result });
            } catch (error) {
              const response = characterApiError(error);
              const body = await response.json().catch(() => ({ error: "message_failed" }));
              await recordServerOutcome(request, "character", /quota|budget/.test(body.error) ? "limit" : "failed", auth.acquisitionEndpointId, body.error).catch(() => undefined);
              send({ type: "error", error: body.error ?? "message_failed" });
            } finally {
              try { controller.close(); } catch { /* Client left. */ }
            }
          })();
        },
      });
      return new NextResponse(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
    }
    const result = await sendCharacterMessage(input);
    await recordServerOutcome(request, "character", "succeeded", auth.acquisitionEndpointId).catch(() => undefined);
    return NextResponse.json(result);
  } catch (error) {
    const response = characterApiError(error);
    const body = await response.clone().json();
    await recordServerOutcome(request, "character", /quota|budget/.test(body.error) ? "limit" : "failed", undefined, body.error).catch(() => undefined);
    return response;
  }
}
