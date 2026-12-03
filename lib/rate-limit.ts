import { createHash } from "node:crypto";

const buckets = new Map<string, { count: number; resetsAt: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 12;

export function isRateLimited(request: Request, scope: string, limit = MAX_REQUESTS) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0];
  const transientKey = createHash("sha256")
    .update(`${scope}:${forwarded || "unknown"}`)
    .digest("hex");
  const now = Date.now();
  if (buckets.size > 10_000) for (const [key, value] of buckets) if (value.resetsAt <= now) buckets.delete(key);
  const current = buckets.get(transientKey);

  if (!current || current.resetsAt <= now) {
    buckets.set(transientKey, { count: 1, resetsAt: now + WINDOW_MS });
    return false;
  }

  current.count += 1;
  return current.count > limit;
}
