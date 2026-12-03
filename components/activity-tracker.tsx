"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { track, type Feature } from "@/lib/telemetry-client";
export function ActivityTracker() {
  const path = usePathname();
  useEffect(() => {
    if (!path.startsWith("/e/")) return;
    const tail = path.split("/")[3];
    const feature: Feature = ["fortune", "compatibility", "character"].includes(tail) ? tail as Feature : "landing";
    void track("visit", feature);
    let interactionAt = 0; let tickAt = Date.now();
    const interact = () => { interactionAt = Date.now(); };
    const heartbeat = () => {
      const now = Date.now();
      const seconds = Math.min(15, Math.floor((now - tickAt) / 1000)); tickAt = now;
      if (document.visibilityState === "visible" && now - interactionAt < 30_000 && seconds > 0) void track("active_time", feature, { metadata: { seconds } });
    };
    const visibility = () => { tickAt = Date.now(); };
    ["pointerdown", "keydown", "scroll", "touchstart"].forEach(e => window.addEventListener(e, interact, { passive: true }));
    document.addEventListener("visibilitychange", visibility);
    const timer = setInterval(heartbeat, 15_000);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", visibility); ["pointerdown", "keydown", "scroll", "touchstart"].forEach(e => window.removeEventListener(e, interact)); void track("view_exit", feature); };
  }, [path]);
  return null;
}
