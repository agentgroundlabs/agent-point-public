"use client";
import { getOrCreateSessionId } from "@/lib/session";
export type Feature = "landing" | "character" | "fortune" | "compatibility" | "support";
let queue: Promise<unknown> = Promise.resolve();
export function track(name: string, feature: Feature, extra: { worldVersionId?: string; metadata?: { seconds?: number; position?: number } } = {}) {
  const publicId = window.location.pathname.match(/^\/e\/([^/]+)/)?.[1];
  if (!publicId) return Promise.resolve();
  const body = JSON.stringify({ eventId: crypto.randomUUID(), occurredAt: new Date().toISOString(), sessionId: getOrCreateSessionId(), publicId, name, feature, ...extra, qa: new URLSearchParams(location.search).get("qa") === "1" });
  // Serialize the first cookie handshake across events; bound network wait.
  queue = queue.catch(() => undefined).then(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch("/api/telemetry", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true, signal: AbortSignal.timeout(5000) }).catch(() => null);
      if (response?.ok || (response && response.status < 500 && response.status !== 429)) return;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }).catch(() => undefined);
  return queue;
}
export function requestHeaders() { return { "content-type": "application/json", "x-point-session": getOrCreateSessionId(), "x-point-request-id": crypto.randomUUID(), "x-point-public-id": window.location.pathname.match(/^\/e\/([^/]+)/)?.[1] ?? "" }; }
