const IDLE_MS = 30 * 60_000;
export function getOrCreateSessionId() {
  const key = "point_visit_v2";
  try {
    const prior = JSON.parse(window.localStorage.getItem(key) || "null") as { id: string; at: number } | null;
    const now = Date.now();
    const id = prior && now - prior.at < IDLE_MS && /^[0-9a-f-]{36}$/i.test(prior.id) ? prior.id : crypto.randomUUID();
    window.localStorage.setItem(key, JSON.stringify({ id, at: now }));
    return id;
  } catch { return crypto.randomUUID(); }
}
