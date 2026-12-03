import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";

export function requireCharacterAdmin(request: NextRequest) {
  const configured = process.env.POINT_ADMIN_TOKEN;
  if (!configured || configured.length < 32) return { error: "admin_not_configured", status: 503 } as const;
  const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!bearer) return { error: "admin_unauthorized", status: 401 } as const;
  const supplied = createHash("sha256").update(bearer).digest();
  const expected = createHash("sha256").update(configured).digest();
  if (!timingSafeEqual(supplied, expected)) return { error: "admin_unauthorized", status: 401 } as const;
  return { ok: true } as const;
}
