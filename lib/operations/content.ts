import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
export const candidateSchema = z.object({
  dedupeKey: z.string().min(8).max(120),
  worldVersionId: z.string().cuid(),
  title: z.string().min(4).max(60), hook: z.string().min(12).max(140),
  firstLine: z.string().min(10).max(180),
  episode: z.string().min(30).max(600),
  sourceUrls: z.array(z.string().url()).max(5),
  rationale: z.string().min(20).max(600),
}).strict();
export const reviewSchema = z.object({
  candidateId: z.string().uuid(),
  action: z.enum(["approve", "reject", "publish", "reduce"]),
  evidence: z.object({ originality: z.string().min(15).max(400), distinctVoice: z.string().min(15).max(400), canonContinuity: z.string().min(15).max(400), openingAppeal: z.string().min(15).max(400), portraitConsistency: z.string().min(15).max(400) }).strict(),
}).strict();
export async function createCandidate(input: z.infer<typeof candidateSchema>) {
  const version = await prisma.characterWorldVersion.findUniqueOrThrow({ where: { id: input.worldVersionId }, include: { variants: true } });
  if (!version.variants.some(v => v.cardAssetId)) throw new Error("portrait_required");
  if (input.hook === version.hook || input.episode === version.firstScene) throw new Error("duplicate_content");
  if (/유명인|실존 인물|미성년|강간|노출 사진/.test(input.episode)) throw new Error("content_review_required");
  return prisma.contentCandidate.upsert({ where: { dedupeKey: input.dedupeKey }, create: { dedupeKey: input.dedupeKey, kind: "episode", worldVersionId: input.worldVersionId, content: input, history: [{ action: "candidate", at: new Date().toISOString() }] }, update: {} });
}
export async function reviewCandidate(input: z.infer<typeof reviewSchema>) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM content_candidates WHERE id = ${input.candidateId} FOR UPDATE`;
    const candidate = await tx.contentCandidate.findUniqueOrThrow({ where: { id: input.candidateId } });
    const history = Array.isArray(candidate.history) ? candidate.history : [];
    if (input.action === "publish" && candidate.status === "published") return candidate;
    let result: Record<string, string> = {};
    if (input.action === "publish") {
      if (candidate.status !== "approved") throw new Error("independent_review_required");
      const content = candidateSchema.parse(candidate.content);
      const old = await tx.characterWorldVersion.findUniqueOrThrow({ where: { id: content.worldVersionId }, include: { variants: true } });
      const latest = await tx.characterWorldVersion.aggregate({ where: { worldId: old.worldId }, _max: { version: true } });
      const next = await tx.characterWorldVersion.create({ data: {
        worldId: old.worldId, version: (latest._max.version ?? 0)+1, status: "active", title: content.title, hook: content.hook,
        playerRole: old.playerRole, premise: old.premise, conflict: old.conflict, secret: old.secret,
        firstScene: old.firstScene + "\n이번 만남: " + content.episode, firstChoices: old.firstChoices as Prisma.InputJsonValue,
        tags: old.tags as Prisma.InputJsonValue, rating: old.rating as Prisma.InputJsonValue,
        provenance: { candidateId: candidate.id, sourceUrls: content.sourceUrls, previousVersionId: old.id },
        generationPromptVersion: "editorial-v2", modelId: "openclaw-editor-reviewed", qualityPolicyVersion: "content-review-v2", publishedAt: new Date(),
        variants: { create: old.variants.filter(v=>v.status==="active").map(v=>({ key: v.key, title: content.title, hook: content.hook, firstLine: content.firstLine, cardAssetId: v.cardAssetId })) },
      } });
      // Existing conversations pin old world and character versions, and continue unchanged.
      await tx.characterWorldVersion.update({ where: { id: old.id }, data: { status: "archived" } });
      result = { publishedVersionId: next.id };
    }
    if (input.action === "reduce") {
      const review = candidate.review as Record<string, unknown>;
      if (typeof review.publishedVersionId === "string") await tx.characterWorldVersion.update({ where: { id: review.publishedVersionId }, data: { status: "archived" } });
    }
    return tx.contentCandidate.update({ where: { id: candidate.id }, data: { status: { approve: "approved", reject: "rejected", publish: "published", reduce: "reduced" }[input.action], review: { ...(candidate.review as object), evidence: input.evidence, ...result }, history: [...history, { action: input.action, at: new Date().toISOString() }] as Prisma.InputJsonArray } });
  });
}
