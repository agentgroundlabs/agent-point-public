import { NextResponse } from "next/server";
import { eventPayloadSchema } from "@/lib/event-schema";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const endpointId = url.searchParams.get("endpointId");
  const sessionId = url.searchParams.get("sessionId");

  if (!endpointId || !sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
    return NextResponse.json({ error: "invalid_query" }, { status: 400 });
  }

  const latestMood = await prisma.event.findFirst({
    where: { endpointId, sessionId, eventName: "mood_checked" },
    orderBy: { createdAt: "desc" },
    select: { metadata: true },
  });
  const metadata = latestMood?.metadata;
  const mood = metadata && typeof metadata === "object" && !Array.isArray(metadata) && "mood" in metadata
    ? metadata.mood
    : null;

  return NextResponse.json({ mood });
}

export async function POST(request: Request) {
  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = eventPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_event" }, { status: 400 });
  }

  const event = parsed.data;

  await prisma.event.create({
    data: {
      endpointId: event.endpointId,
      sessionId: event.sessionId,
      capabilityId: event.capabilityId,
      eventName: event.eventName,
      metadata: event.metadata ?? {},
    },
  });

  return new NextResponse(null, { status: 202 });
}
