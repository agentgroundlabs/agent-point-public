export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const key = Symbol.for("point.character.image.worker.started");
  const state = globalThis as typeof globalThis & { [key: symbol]: boolean };
  if (state[key]) return;
  state[key] = true;
  const { tickImageWorker } = await import("@/lib/character/image-worker");
  const { tickOperationsMonitor } = await import("@/lib/operations/monitor");
  const { tickPaymentWorker } = await import("@/lib/commerce/payments");
  const { expirePersonalUploads } = await import("@/lib/character/private-uploads");
  const { tickPushWorker } = await import("@/lib/push/service");
  const commerce = setInterval(() => { void expirePersonalUploads().catch(() => console.error("point_upload_expiry_failed")); void tickPaymentWorker().catch(() => console.error("point_payment_worker_failed")); void tickPushWorker().catch(() => console.error("point_push_worker_failed")); }, 60_000);
  commerce.unref();
  const operations = setInterval(() => { void tickOperationsMonitor().catch(() => console.error("point_operations_monitor_failed")); }, 60_000);
  operations.unref();
  const timer = setInterval(() => { void tickImageWorker().catch(() => undefined); }, 5_000);
  timer.unref();
}
