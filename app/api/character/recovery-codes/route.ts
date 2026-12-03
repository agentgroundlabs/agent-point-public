import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireCharacterAuth } from "@/lib/character/auth";
import { sha256 } from "@/lib/character/crypto";
import { characterApiError } from "@/lib/character/http";
import { prisma } from "@/lib/prisma";

export async function POST() {
  try {
    const auth = await requireCharacterAuth();
    const raw = Array.from({ length: 8 }, () => randomBytes(16).toString("hex").toUpperCase());
    await prisma.$transaction(async (tx) => {
      await tx.recoveryCode.updateMany({ where: { userId: auth.userId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.recoveryCode.createMany({ data: raw.map((code) => ({ userId: auth.userId, secretHash: sha256(code) })) });
    });
    return NextResponse.json({ codes: raw.map((code) => code.match(/.{1,4}/g)!.join("-")) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return characterApiError(error); }
}
