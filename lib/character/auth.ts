import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { CHARACTER_SESSION_COOKIE, getCharacterConfig } from "@/lib/character/config";
import { randomToken, sha256 } from "@/lib/character/crypto";

export async function createCharacterSession(browserKeyId: string) {
  const raw = randomToken();
  const expiresAt = new Date(Date.now() + getCharacterConfig().sessionHours * 60 * 60 * 1000);
  await prisma.characterAuthSession.create({
    data: { browserKeyId, credentialHash: sha256(raw), expiresAt },
  });
  const jar = await cookies();
  jar.set(CHARACTER_SESSION_COOKIE, raw, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  return expiresAt;
}

export async function assertCharacterAccountRestorable(userId: string) {
  const current = await getCharacterAuth();
  if (current && current.userId !== userId) {
    const activity = await prisma.characterConversation.count({ where: { userId: current.userId } });
    const paid = await prisma.pointLot.count({ where: { userId: current.userId, source: "paid", remaining: { gt: 0 } } });
    if (activity || paid) throw new CharacterAuthError("current_account_has_history", 409);
  }
  return current;
}

export async function restoreCharacterAccount(userId: string) {
  const current = await assertCharacterAccountRestorable(userId);
  if (current && current.userId !== userId) {
    await prisma.$transaction([
      prisma.pushInstallation.updateMany({ where: { userId: current.userId }, data: { active: false, withdrawnAt: new Date() } }),
      prisma.characterAuthSession.updateMany({ where: { browserKeyId: current.browserKeyId }, data: { revokedAt: new Date() } }),
      prisma.browserKey.update({ where: { id: current.browserKeyId }, data: { userId } }),
    ]);
    return createCharacterSession(current.browserKeyId);
  }
  if (current?.userId === userId) return createCharacterSession(current.browserKeyId);
  const browserKey = await prisma.browserKey.findFirst({ where: { userId, status: "active" }, select: { id: true } });
  if (!browserKey) throw new CharacterAuthError("account_unavailable", 409);
  return createCharacterSession(browserKey.id);
}

export async function getCharacterAuth() {
  const raw = (await cookies()).get(CHARACTER_SESSION_COOKIE)?.value;
  if (!raw) return null;
  const session = await prisma.characterAuthSession.findFirst({
    where: {
      credentialHash: sha256(raw),
      revokedAt: null,
      expiresAt: { gt: new Date() },
      browserKey: { status: "active", user: { status: "active" } },
    },
    include: { browserKey: { include: { user: true } } },
  });
  if (!session) return null;
  const stale = Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1000;
  if (stale) {
    void prisma.$transaction([
      prisma.characterAuthSession.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }),
      prisma.browserKey.update({ where: { id: session.browserKeyId }, data: { lastSeenAt: new Date() } }),
      prisma.characterUser.update({ where: { id: session.browserKey.userId }, data: { lastSeenAt: new Date() } }),
    ]);
  }
  return {
    sessionId: session.id,
    browserKeyId: session.browserKeyId,
    userId: session.browserKey.userId,
    user: session.browserKey.user,
  };
}

export async function requireCharacterAuth() {
  const auth = await getCharacterAuth();
  if (!auth) throw new CharacterAuthError("unauthorized", 401);
  return auth;
}

export async function requireCharacterAccount() {
  const auth = await requireCharacterAuth();
  const source = auth.user.acquisitionEndpointId ? await prisma.endpoint.findUnique({ where: { id: auth.user.acquisitionEndpointId }, select: { siteId: true } }) : null;
  const venue = await prisma.endpoint.findFirst({ where: { kind: "venue", status: "active", ...(source ? { siteId: source.siteId } : {}) }, select: { id: true } });
  const acquisitionEndpointId = venue?.id ?? auth.user.acquisitionEndpointId;
  if (!acquisitionEndpointId) throw new CharacterAuthError("account_source_missing", 409);
  return { ...auth, acquisitionEndpointId };
}

export class CharacterAuthError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}
