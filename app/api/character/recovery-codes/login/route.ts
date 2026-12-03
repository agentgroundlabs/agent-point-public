import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertCharacterAccountRestorable, restoreCharacterAccount } from "@/lib/character/auth";
import { sha256 } from "@/lib/character/crypto";
import { characterApiError } from "@/lib/character/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({ code: z.string().trim().min(32).max(39) }).strict();

export async function POST(request: NextRequest) {
  try {
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const normalized = parsed.data.code.replaceAll("-", "").toUpperCase();
    if (!/^[A-F0-9]{32}$/.test(normalized)) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const code = await prisma.recoveryCode.findUnique({
      where: { secretHash: sha256(normalized) },
      include: { user: { select: { id: true, status: true } } },
    });
    if (!code || code.usedAt || code.revokedAt || code.user.status !== "active") {
      return NextResponse.json({ error: "code_invalid" }, { status: 401 });
    }
    await assertCharacterAccountRestorable(code.userId);
    const consumed = await prisma.recoveryCode.updateMany({
      where: { id: code.id, usedAt: null, revokedAt: null }, data: { usedAt: new Date() },
    });
    if (!consumed.count) return NextResponse.json({ error: "code_used" }, { status: 409 });
    await restoreCharacterAccount(code.userId);
    return NextResponse.json({ restored: true });
  } catch (error) { return characterApiError(error); }
}
