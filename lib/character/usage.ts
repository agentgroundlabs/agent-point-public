import { quoteProduct, type ProductCode } from "@/lib/commerce/catalog";
import { reserveProduct, settleProduct, walletSummary } from "@/lib/commerce/wallet";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCharacterConfig } from "@/lib/character/config";

async function usageAttribution(db: Pick<typeof prisma, "analyticsEvent" | "characterUser">, userId: string, requestId: string) {
  const event = await db.analyticsEvent.findFirst({ where: { userId, requestId, name: "requested", authority: "server" }, orderBy: { createdAt: "asc" },
    select: { trafficClass: true, sessionId: true, endpointId: true, version: true } });
  const user = await db.characterUser.findUnique({ where: { id: userId }, select: { trafficClass: true } });
  return { trafficClass: user?.trafficClass === "test" ? "test" : event?.trafficClass ?? user?.trafficClass ?? "unattributed",
    sessionId: event?.sessionId, endpointId: event?.endpointId, analyticsVersion: event?.version };
}

const RATE_VERSION = "openai-2026-10-03";

const TEXT_RATES_USD_PER_MILLION: Record<
  string,
  { input: number; cachedInput: number; output: number }
> = {
  "gpt-6-luna": { input: 0.1, cachedInput: 0.01, output: 0.5 },
  "gpt-6.1-sol": { input: 2, cachedInput: 0.1, output: 10 },
};

const LEGACY_TEXT_RATE = { input: 0.75, cachedInput: 0.075, output: 4.5 };

export function kstParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { dayKst: `${value.year}-${value.month}-${value.day}`, monthKst: `${value.year}-${value.month}` };
}

export function estimateTextCostMicros(
  model: string,
  inputTokens: number,
  outputTokens: number,
  cached = 0,
) {
  const rate = TEXT_RATES_USD_PER_MILLION[model] ?? LEGACY_TEXT_RATE;
  const uncached = Math.max(0, inputTokens - cached);
  return BigInt(Math.ceil(
    uncached * rate.input + cached * rate.cachedInput + outputTokens * rate.output,
  ));
}

export function estimateImageCostMicros(inputTokens: number, outputTokens: number) {
  return BigInt(Math.ceil(inputTokens * 5 + outputTokens * 30));
}

async function reserveUsageOnce(input: {
  userId: string;
  requestId: string;
  kind: "message" | "image";
  category: "conversation" | "image" | "content";
  estimatedCostMicros: bigint;
  reserveProviderBudget?: boolean;
  productCode?: ProductCode;
  bundleUsageId?: string;
}) {
  const config = getCharacterConfig();
  const productCode = input.productCode ?? (input.kind === "image" ? "scene_illustration" : "chat_basic");
  const amount = input.kind === "image" ? quoteProduct(productCode).points : 1;
  const limit = input.kind === "message" ? config.messagesPerDay : config.trialPointsPerDay;
  const { dayKst, monthKst } = kstParts();
  const dailyLimit = BigInt(Math.round(config.dailyBudgetUsd * 1_000_000));
  const monthlyLimit = BigInt(Math.round(config.monthlyBudgetUsd * 1_000_000));
  const reservationKey = `${input.kind}:${input.userId}:${input.requestId}`;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.trialUsageLedger.findUnique({ where: { reservationKey } });
    const product = await tx.productUsage.findUnique({ where: { requestKey: reservationKey } });
    if (product && product.productCode !== productCode) throw new Error("request_conflict");
    if (existing && existing.status !== "released") return { reservationKey, dayKst, alreadyReserved: true };

    await reserveProduct(tx, { userId: input.userId, requestId: input.requestId, requestKey: reservationKey, productCode, bundleUsageId: input.bundleUsageId });
    // Serialize the global budget across users without holding a lock over provider I/O.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(731926)`;
    const used = await tx.trialUsageLedger.aggregate({
      where: { userId: input.userId, dayKst, kind: input.kind, status: { in: ["reserved", "committed"] } },
      _sum: { amount: true },
    });
    if (input.kind === "message" && (used._sum.amount ?? 0) + amount > limit) throw new UsageLimitError("user_quota_reached");
    if (input.kind === "image") {
      const deliveries = await tx.trialUsageLedger.count({
        where: { userId: input.userId, dayKst, kind: "image", status: { in: ["reserved", "committed"] } },
      });
      if (deliveries >= config.imagesPerDay) throw new UsageLimitError("user_quota_reached");
    }

    const reserveProviderBudget = input.reserveProviderBudget !== false;
    const [daily, monthly] = reserveProviderBudget ? await Promise.all([
      tx.budgetReservation.aggregate({
        where: { dayKst, status: { in: ["reserved", "committed"] } },
        _sum: { amountMicros: true },
      }),
      tx.budgetReservation.aggregate({
        where: { monthKst, status: { in: ["reserved", "committed"] } },
        _sum: { amountMicros: true },
      }),
    ]) : [{ _sum: { amountMicros: 0n } }, { _sum: { amountMicros: 0n } }];
    if (reserveProviderBudget && (daily._sum.amountMicros ?? 0n) + input.estimatedCostMicros > dailyLimit) {
      throw new UsageLimitError("daily_budget_reached");
    }
    if (reserveProviderBudget && (monthly._sum.amountMicros ?? 0n) + input.estimatedCostMicros > monthlyLimit) {
      throw new UsageLimitError("monthly_budget_reached");
    }

    await tx.trialUsageLedger.upsert({
      where: { reservationKey },
      update: { status: "reserved", dayKst, amount },
      create: {
        userId: input.userId,
        dayKst,
        kind: input.kind,
        amount,
        reservationKey,
        requestId: input.requestId,
      },
    });
    if (reserveProviderBudget) {
      await tx.budgetReservation.upsert({
        where: { reservationKey },
        update: { status: "reserved", dayKst, monthKst, amountMicros: input.estimatedCostMicros },
        create: {
          userId: input.userId,
          reservationKey,
          requestId: input.requestId,
          dayKst,
          monthKst,
          category: input.category,
          amountMicros: input.estimatedCostMicros,
        },
      });
    }
    return { reservationKey, dayKst, alreadyReserved: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function commitQuotaOnly(userId: string, requestId: string, kind: "message" | "image") {
  const reservationKey = `${kind}:${userId}:${requestId}`;
  await prisma.$transaction(async tx => {
    await settleProduct(tx, reservationKey, true);
    await tx.trialUsageLedger.updateMany({ where: { reservationKey, status: "reserved" }, data: { status: "committed" } });
  });
}

export async function commitUsage(input: {
  userId: string;
  requestId: string;
  kind: "message" | "image";
  category: string;
  modelId: string;
  inputTokens?: number;
  cachedInputTokens?: number;
  reasoningTokens?: number;
  latencyMs?: number;
  resultId?: string;
  outputTokens?: number;
  imageInputTokens?: number;
  imageOutputTokens?: number;
  estimatedCostMicros: bigint;
}, transaction?: Omit<typeof prisma, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">) {
  const reservationKey = `${input.kind}:${input.userId}:${input.requestId}`;
  const apply = async (tx: Omit<typeof prisma, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">) => {
  await settleProduct(tx, reservationKey, true, input.resultId);
  await tx.trialUsageLedger.update({ where: { reservationKey }, data: { status: "committed" } });
  const aux = input.kind === "image" ? await tx.apiUsage.aggregate({ where: { requestId: { startsWith: `${input.requestId}:` } }, _sum: { estimatedCostMicros: true } }) : null;
  await tx.budgetReservation.update({ where: { reservationKey }, data: { status: "committed", amountMicros: input.estimatedCostMicros + (aux?._sum.estimatedCostMicros ?? 0n) } });
  await tx.apiUsage.upsert({
      where: { requestId: input.requestId },
      create: {
        ...await usageAttribution(tx, input.userId, input.requestId),
        userId: input.userId, requestId: input.requestId, category: input.category, modelId: input.modelId,
        reasoningTokens: input.reasoningTokens ?? 0, latencyMs: input.latencyMs, measurement: "provider_tokens_estimated_cost", inputTokens: input.inputTokens ?? 0, cachedInputTokens: input.cachedInputTokens ?? 0, outputTokens: input.outputTokens ?? 0,
        imageInputTokens: input.imageInputTokens ?? 0, imageOutputTokens: input.imageOutputTokens ?? 0,
        estimatedCostMicros: input.estimatedCostMicros, rateVersion: RATE_VERSION,
      }, update: {},
  });
  };
  if (transaction) await apply(transaction);
  else await prisma.$transaction(apply);
}

export async function releaseUsage(userId: string, requestId: string, kind: "message" | "image") {
  const reservationKey = `${kind}:${userId}:${requestId}`;
  await prisma.$transaction(async tx => {
    await settleProduct(tx, reservationKey, false);
    await tx.trialUsageLedger.updateMany({ where: { reservationKey, status: "reserved" }, data: { status: "released" } });
    await tx.budgetReservation.updateMany({ where: { reservationKey, status: "reserved" }, data: { status: "released" } });
  });
}

export async function recordProviderCostAndReleaseQuota(input: {
  userId: string;
  requestId: string;
  kind: "message" | "image";
  category: string;
  modelId: string;
  imageInputTokens?: number;
  imageOutputTokens?: number;
  estimatedCostMicros: bigint;
}) {
  const reservationKey = `${input.kind}:${input.userId}:${input.requestId}`;
  const aux = input.kind === "image" ? await prisma.apiUsage.aggregate({ where: { requestId: { startsWith: `${input.requestId}:` } }, _sum: { estimatedCostMicros: true } }) : null;
  await prisma.$transaction(tx => settleProduct(tx, reservationKey, false));
  await prisma.$transaction([
    prisma.trialUsageLedger.updateMany({ where: { reservationKey, status: "reserved" }, data: { status: "released" } }),
    prisma.budgetReservation.updateMany({
      where: { reservationKey, status: "reserved" },
      data: { status: "committed", amountMicros: input.estimatedCostMicros + (aux?._sum.estimatedCostMicros ?? 0n) },
    }),
    prisma.apiUsage.upsert({
      where: { requestId: input.requestId },
      create: {
        ...await usageAttribution(prisma, input.userId, input.requestId),
        userId: input.userId,
        requestId: input.requestId,
        category: input.category,
        modelId: input.modelId,
        imageInputTokens: input.imageInputTokens ?? 0,
        imageOutputTokens: input.imageOutputTokens ?? 0,
        estimatedCostMicros: input.estimatedCostMicros,
        rateVersion: RATE_VERSION,
      },
      update: {},
    }),
  ]);
}

export async function getUsage(userId: string) {
  const { dayKst } = kstParts();
  const config = getCharacterConfig();
  const rows = await prisma.trialUsageLedger.groupBy({
    by: ["kind", "status"],
    where: { userId, dayKst, status: { in: ["reserved", "committed"] } },
    _sum: { amount: true },
  });
  const messageUsed = rows
    .filter((row) => row.kind === "message")
    .reduce((sum, row) => sum + (row._sum.amount ?? 0), 0);

  const wallet = await walletSummary(userId);
  const pointsUsed = config.trialPointsPerDay - wallet.trial.available;
  const pointsReserved = wallet.trial.reserved;
  const imageDeliveries = await prisma.trialUsageLedger.count({
    where: { userId, dayKst, kind: "image", status: { in: ["reserved", "committed"] } },
  });
  return {
    dayKst,
    messages: { used: messageUsed, limit: config.messagesPerDay },
    images: { used: imageDeliveries, limit: config.imagesPerDay, remaining: Math.max(0, config.imagesPerDay - imageDeliveries) },
    points: {
      granted: config.trialPointsPerDay,
      used: pointsUsed,
      reserved: pointsReserved,
      remaining: Math.max(0, config.trialPointsPerDay - pointsUsed),
      imageCost: config.imagePoints,
    },
  };
}

export class UsageLimitError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export async function reserveUsage(input: Parameters<typeof reserveUsageOnce>[0]) {
  for (let attempt=0; attempt<3; attempt++) { try { return await reserveUsageOnce(input); } catch(error) { if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034" || attempt===2) throw error; } }
  throw new Error("reservation_conflict");
}
