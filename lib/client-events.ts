"use client";

import { track, type Feature } from "@/lib/telemetry-client";
import { getOrCreateSessionId } from "@/lib/session";

export function logEvent(payload: {
  endpointId: string;
  capabilityId?: string;
  eventName: string;
  metadata?: Record<string, string | number>;
}) {
  const feature = location.pathname.includes("/fortune") ? "fortune" : location.pathname.includes("/compatibility") ? "compatibility" : "landing";
  const mapped = payload.eventName.endsWith("form_viewed") ? "form_viewed" : payload.eventName.endsWith("_generated") ? "result_viewed" : undefined;
  if (mapped) void track(mapped, (payload.eventName === "character_teaser_selected" ? "character" : feature) as Feature);
  const body = JSON.stringify({
    ...payload,
    sessionId: getOrCreateSessionId(),
  });

  if (navigator.sendBeacon) {
    navigator.sendBeacon(
      "/api/events",
      new Blob([body], { type: "application/json" }),
    );
    return;
  }

  void fetch("/api/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
  });
}

export async function recordEvent(payload: {
  endpointId: string;
  capabilityId?: string;
  eventName: string;
  metadata?: Record<string, string | number | null>;
}) {
  const response = await fetch("/api/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ...payload,
      sessionId: getOrCreateSessionId(),
    }),
    keepalive: true,
  });

  if (!response.ok) throw new Error("event_not_recorded");
}
