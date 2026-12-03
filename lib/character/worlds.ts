import { products, PRICE_VERSION, productEnabled } from "@/lib/commerce/catalog";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { buildCharacterSignalScores, rankCharacterRecommendations, exposureAdjustedScores } from "@/lib/character/recommendation";

export function stableBucket(value: string, count: number) {
  const hash = createHash("sha256").update(value).digest();
  return hash.readUInt32BE(0) % count;
}

export async function getCharacterFeed(userId?: string) {
  const versions = await prisma.characterWorldVersion.findMany({
    where: { status: { in: ["test", "active"] }, world: { status: "active" } },
    include: {
      world: { include: { characters: { include: { versions: { orderBy: { version: "desc" }, take: 1 } } } } },
      variants: { where: { status: "active" }, orderBy: { key: "asc" } },
    },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
    take: 24,
  });
  const seenWorlds = new Set<string>();
  const playable = versions.filter(v => {
    if (seenWorlds.has(v.worldId) || !v.world.characters[0]?.versions[0] || !v.variants.length) return false;
    seenWorlds.add(v.worldId); return true;
  });
  const references = await prisma.characterAsset.findMany({ where: { id: { in: playable.flatMap(v => v.world.characters[0]?.versions[0]?.canonicalAssetId ? [v.world.characters[0].versions[0].canonicalAssetId!] : []) } }, select: { id: true, promptVersion: true } });
  const items = playable.map((version) => {
    const reference = references.find(a => a.id === version.world.characters[0]?.versions[0]?.canonicalAssetId);
    const photoProduct: "scene_illustration" | "scene_photo" = reference?.promptVersion.includes("illustration") ? "scene_illustration" : "scene_photo";
    const variants = version.variants.length ? version.variants : [];
    const variant = variants.length
      ? variants[stableBucket(`${userId ?? "anonymous"}:${version.worldId}`, variants.length)]
      : null;
    const tags = version.tags && typeof version.tags === "object" && !Array.isArray(version.tags)
      ? version.tags as Record<string, string>
      : {};
    return {
      photoProduct, photoPrice: products[photoProduct].points, photoAvailable: productEnabled(photoProduct), priceVersion: PRICE_VERSION,
      characterVersionId: version.world.characters[0]?.versions[0]?.id,
      worldId: version.worldId,
      familyKey: version.world.familyKey,
      worldVersionId: version.id,
      title: variant?.title ?? version.title,
      hook: variant?.hook ?? version.hook,
      firstLine: variant?.firstLine ?? version.firstScene,
      firstScene: version.firstScene,
      premise: version.premise,
      playerRole: version.playerRole,
      firstChoices: Array.isArray(version.firstChoices)
        ? version.firstChoices.filter((choice): choice is string => typeof choice === "string")
        : [],
      characterName: version.world.characters[0]?.versions[0]?.name ?? "Character",
      variantId: variant?.id ?? null,
      cardAssetId: variant?.cardAssetId ?? version.world.characters[0]?.versions[0]?.canonicalAssetId ?? null,
      tags,
      cardImageUrl: null,
      introAssetId: version.world.characters[0]?.versions[0]?.canonicalAssetId ?? variant?.cardAssetId ?? null,
      presetImages: [],
    };
  });

  const versionIds = items.map((item) => item.worldVersionId);
  const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1_000);
  const globalEvents = await prisma.analyticsEvent.findMany({
    where: { worldVersionId: { in: versionIds }, createdAt: { gte: new Date(Date.now() - 28 * 86400000) }, trafficClass: "customer", name: { in: ["world_impression", "world_open", "first_reply", "sustained_conversation", "character_returned"] } },
    select: { worldVersionId: true, name: true, userId: true, visitorId: true, createdAt: true },
    orderBy: { createdAt: "desc" }, take: 20000,
  });

  let preferences: Record<string, unknown> = {};
  let personalScores = new Map<string, number>();
  if (userId) {
    const [user, personalEvents] = await Promise.all([
      prisma.characterUser.findUnique({
        where: { id: userId },
        select: { personalizationEnabled: true, tasteProfile: { select: { profile: true } } },
      }),
      prisma.characterEvent.findMany({
        where: { userId, worldVersionId: { in: versionIds }, occurredAt: { gte: since } },
        select: { worldVersionId: true, eventName: true },
        take: 1_000,
      }),
    ]);
    if (user?.personalizationEnabled) {
      preferences = user.tasteProfile?.profile && typeof user.tasteProfile.profile === "object" && !Array.isArray(user.tasteProfile.profile)
        ? user.tasteProfile.profile as Record<string, unknown>
        : {};
      personalScores = buildCharacterSignalScores(personalEvents);
    }
  }

  const startsByWorld = new Map<string, Set<string>>();
  for (const event of globalEvents) {
    if (event.name !== "first_reply" || !event.userId || !event.worldVersionId) continue;
    const users = startsByWorld.get(event.worldVersionId) ?? new Set<string>();
    users.add(event.userId); startsByWorld.set(event.worldVersionId, users);
  }
  const viewCounts = new Map<string, Set<string>>();
  for (const e of globalEvents) {
    if (e.name !== "world_open" || !e.worldVersionId || !e.userId) continue;
    const people = viewCounts.get(e.worldVersionId) ?? new Set<string>(); people.add(e.userId); viewCounts.set(e.worldVersionId, people);
  }
  const globalScores = exposureAdjustedScores(globalEvents);
  const ranked = rankCharacterRecommendations({
    items,
    preferences,
    personalScores,
    globalScores,
    stableTieBreaker: (worldVersionId) => stableBucket(`${userId ?? "anonymous"}:${worldVersionId}`, 10_000),
  });
  const result = ranked.map(item => ({ ...item, rankingVersion: "exposure-bayes-v1", trendingScore: startsByWorld.get(item.worldVersionId)?.size ?? 0, trendingViews: viewCounts.get(item.worldVersionId)?.size ?? 0, trendingCount: startsByWorld.get(item.worldVersionId)?.size ?? 0 }));
  // Cold start has no behavioral evidence: keep the approved 7:3 women/men,
  // 5:5 illustration/photo introduction. Never override learned recommendations.
  if (!globalEvents.some(event => event.name !== "world_impression") && personalScores.size === 0 && Object.keys(preferences).length === 0) {
    const introduction = ["next-room-recording", "moonlight-convenience-listener", "room-302-after-midnight", "tomorrow-departure-platform", "night-market-merchant-fantasy", "hostile-takeover-ex-fiancee", "rainy-greenhouse-rest", "upstairs-three-knocks", "will-names-former-lover", "new-boss-is-ex-boyfriend"];
    return result.sort((a, b) => (introduction.indexOf(a.familyKey) < 0 ? 100 : introduction.indexOf(a.familyKey)) - (introduction.indexOf(b.familyKey) < 0 ? 100 : introduction.indexOf(b.familyKey)));
  }
  // A stable exploration slot gives low-exposure original content a chance.
  const unseen = result.filter(item => !globalScores.has(item.worldVersionId));
  if (unseen.length && result.length > 3) {
    const pick = unseen[stableBucket(`${userId ?? "new"}:exploration`, unseen.length)];
    const index = result.findIndex(item => item.worldVersionId === pick.worldVersionId);
    if (index > 2) result.splice(2, 0, ...result.splice(index, 1));
  }
  return result;
}
