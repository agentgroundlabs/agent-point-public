import { lockWallet } from "@/lib/commerce/wallet";
import { extractScene, checkSceneImage } from "./scene-snapshot";
import { personalUpload } from "./private-uploads";
import { createBundleContent } from "./bundle-content";
import { PRICE_VERSION, productEnabled } from "@/lib/commerce/catalog";
import { assertProviderAvailable, providerFailure, providerRecovered } from "@/lib/operations/incidents";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { toFile } from "openai/uploads";
import { prisma } from "@/lib/prisma";
import { getCharacterConfig, CHARACTER_IMAGE_PROMPT_VERSION, CHARACTER_POLICY_VERSION } from "@/lib/character/config";
import { buildSceneImagePrompt } from "@/lib/character/image-prompts";
import {
  buildSharedScenePrompt,
  chooseSharedScene,
  sharedSceneMatchKey,
  sharedSceneSchema,
} from "@/lib/character/photo-scenes";
import { characterImageOpenAI, classifyOpenAIError } from "@/lib/character/openai";
import { recordCharacterEvent } from "@/lib/character/events";
import {
  commitQuotaOnly,
  commitUsage,
  estimateImageCostMicros,
  kstParts,
  recordProviderCostAndReleaseQuota,
  releaseUsage,
  reserveUsage,
  UsageLimitError,
} from "@/lib/character/usage";

const SCENE_ESTIMATE_MICROS = 150_000n;

type ImageJobInput = {
  productCode?: string;
  uploadedAssetId?: string;
  selectedMemories?: string[];
  selectionKey?: string;
  imageSettings?: {quality:string;size:string};
  conversationId: string;
  sceneMessageId: string;
  primaryClientRequestId: string;
  requestKind: "shared" | "private";
  sceneDefinition: unknown;
};

type EnqueueInput = {
  userId: string;
  conversationId: string;
  sceneMessageId: string;
  clientRequestId: string;
  requestKind: "button" | "inline";
  productCode?: "scene_illustration" | "scene_photo" | "scene_editorial" | "scene_with_me" | "character_extra" | "character_letter";
  uploadedAssetId?: string;
  memoryIds?: string[];
  priceVersion?: string;
};

export async function listConversationSceneImages(input: { userId: string; conversationId: string }) {
  const requests = await prisma.photoRequest.findMany({
    where: {
      userId: input.userId,
      conversationId: input.conversationId,
      status: "succeeded",
      assetId: { not: null },
      delivery: { isNot: null },
    },
    select: { sceneMessageId: true, assetId: true, completedAt: true },
    orderBy: { completedAt: "asc" },
  });
  return requests.flatMap((request) => request.assetId ? [{
    sceneMessageId: request.sceneMessageId,
    assetUrl: `/api/character/assets/${request.assetId}`,
    createdAt: request.completedAt,
  }] : []);
}

async function unseenSharedAsset(userId: string, characterVersionId: string, matchKey: string) {
  const seenFamilies = (await prisma.photoDelivery.findMany({
    where: { userId, familyId: { not: null } },
    select: { familyId: true },
  })).flatMap((row) => row.familyId ? [row.familyId] : []);
  return prisma.characterAsset.findFirst({
    where: {
      characterVersionId,
      visibility: "shared",
      status: "active",
      eligibilityStatus: "eligible",
      policyVersion: CHARACTER_POLICY_VERSION,
      matchKey,
      approvedAt: { not: null },
      revokedAt: null,
      deliveries: { none: { userId } },
      ...(seenFamilies.length ? { OR: [{ familyId: null }, { familyId: { notIn: seenFamilies } }] } : {}),
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function enqueueSceneImage(input: EnqueueInput, poolRaceRetry = 0) {
  const selectionKey=createHash("sha256").update(JSON.stringify({product:input.productCode,upload:input.uploadedAssetId??null,memories:[...new Set(input.memoryIds??[])].sort()})).digest("hex");
  const existing = await prisma.photoRequest.findUnique({
    where: { userId_clientRequestId: { userId: input.userId, clientRequestId: input.clientRequestId } },
  });
  if (existing) { const job=existing.generationJobId?await prisma.generationJob.findUnique({where:{id:existing.generationJobId},select:{input:true}}):null;const saved=job?.input as ImageJobInput|undefined; if((saved?.selectionKey&&saved.selectionKey!==selectionKey)||(saved?.productCode&&saved.productCode!==input.productCode))throw Error("request_conflict"); if (existing.conversationId !== input.conversationId || existing.sceneMessageId !== input.sceneMessageId) throw new Error("request_conflict"); return existing; }

  await assertProviderAvailable("photo");
  const active = await prisma.photoRequest.findFirst({
    where: { userId: input.userId, status: { in: ["queued", "running"] } },
    select: { id: true },
  });
  if (active) throw new UsageLimitError("image_concurrency_reached");

  const conversation = await prisma.characterConversation.findFirst({
    where: { id: input.conversationId, userId: input.userId, status: "active" },
    include: {
      characterVersion: true,
      messages: { orderBy: { sequence: "desc" }, take: 12 },
    },
  });
  const sceneMessage = conversation?.messages.find((message) => message.id === input.sceneMessageId && message.role === "assistant");
  if (!conversation || !sceneMessage) throw new Error("invalid_request");

  const canonical = conversation.characterVersion.canonicalAssetId ? await prisma.characterAsset.findUnique({ where: { id: conversation.characterVersion.canonicalAssetId }, select: { promptVersion: true } }) : null;
  const advanced = input.productCode && ["scene_editorial","scene_with_me","character_extra","character_letter"].includes(input.productCode);
  const productCode = advanced ? input.productCode! : canonical?.promptVersion.includes("illustration") ? "scene_illustration" : "scene_photo";
  if(!productEnabled(productCode))throw Error("product_unavailable");
  if(productCode==="scene_with_me"){if(!input.uploadedAssetId)throw Error("photo_consent_required");await personalUpload(input.userId,input.uploadedAssetId);}else if(input.uploadedAssetId)throw Error("invalid_request");
  const memoryOwner=await prisma.characterUser.findUniqueOrThrow({where:{id:input.userId},select:{memoryEpoch:true}});
  const selectedMemories=input.memoryIds?.length?await prisma.memoryFact.findMany({where:{id:{in:input.memoryIds},userId:input.userId,conversationId:input.conversationId,memoryEpoch:memoryOwner.memoryEpoch,deletedAt:null},select:{content:true}}):[];
  if(selectedMemories.length!==new Set(input.memoryIds??[]).size)throw Error("invalid_request");
  const matchesSelection=(p:{generationJob:{input:Prisma.JsonValue}|null})=>{const saved=p.generationJob?.input as ImageJobInput|undefined;return advanced?saved?.selectionKey===selectionKey:!saved?.productCode||saved.productCode===productCode;};
  if (input.priceVersion !== PRICE_VERSION || input.productCode !== productCode) throw new Error("price_confirmation_required");
  const delivered = (await prisma.photoRequest.findMany({ where: { userId: input.userId, sceneMessageId: input.sceneMessageId, status: "succeeded" },include:{generationJob:{select:{input:true}}} })).find(matchesSelection);
  if (delivered) return delivered;
  // A generic pool scene can contradict the conversation. Keep photo requests
  // tied to the actual assistant turn until scene-level matching is available.
  const shared = false;
  const sceneDefinition = shared
    ? chooseSharedScene(conversation.characterVersionId, conversation.sceneIndex)
    : { privateSceneMessageId: sceneMessage.id, conversationId: conversation.id, sceneVersion: sceneMessage.sequence, templateVersion: "private-scene-v2", policyVersion: CHARACTER_POLICY_VERSION, pinnedContext: conversation.messages.filter(m => m.sequence <= sceneMessage.sequence).reverse().map(m => `${m.role}: ${m.content}`).join("\n"), pinnedSummary: conversation.summary };
  const matchKey = shared ? sharedSceneMatchKey({
    characterVersionId: conversation.characterVersionId,
    canonicalAssetId: conversation.characterVersion.canonicalAssetId,
    scene: sharedSceneSchema.parse(sceneDefinition),
  }) : null;
  const quotaDate = kstParts().dayKst;

  if (matchKey) {
    const asset = await unseenSharedAsset(input.userId, conversation.characterVersionId, matchKey);
    if (asset) {
      await reserveUsage({
        userId: input.userId,
        requestId: input.clientRequestId,
        kind: "image",
        category: "image",
        estimatedCostMicros: 0n,
        reserveProviderBudget: false,
      });
      try {
        const request = await prisma.$transaction(async (tx) => {
          const photoRequest = await tx.photoRequest.create({
            data: {
              userId: input.userId,
              conversationId: conversation.id,
              characterVersionId: conversation.characterVersionId,
              sceneMessageId: sceneMessage.id,
              clientRequestId: input.clientRequestId,
              quotaDate,
              requestKind: "shared",
              source: "shared_pool",
              status: "succeeded",
              matchKey,
              sceneDefinition,
              assetId: asset.id,
              completedAt: new Date(),
            },
          });
          await tx.photoDelivery.create({
            data: { photoRequestId: photoRequest.id, userId: input.userId, assetId: asset.id, familyId: asset.familyId },
          });
          return photoRequest;
        });
        await commitQuotaOnly(input.userId, input.clientRequestId, "image");
        return request;
      } catch (error) {
        await releaseUsage(input.userId, input.clientRequestId, "image");
        throw error;
      }
    }

    const pendingJob = await prisma.generationJob.findFirst({
      where: { idempotencyKey: `pool:${matchKey}`, status: { in: ["queued", "running"] } },
    });
    if (pendingJob) {
      await reserveUsage({
        userId: input.userId,
        requestId: input.clientRequestId,
        kind: "image",
        category: "image",
        estimatedCostMicros: 0n,
        reserveProviderBudget: false,
      });
      try {
        return await prisma.photoRequest.create({
          data: {
            userId: input.userId,
            conversationId: conversation.id,
            characterVersionId: conversation.characterVersionId,
            sceneMessageId: sceneMessage.id,
            clientRequestId: input.clientRequestId,
            quotaDate,
            requestKind: "shared",
            source: "new_generation",
            matchKey,
            sceneDefinition,
            generationJobId: pendingJob.id,
          },
        });
      } catch (error) {
        await releaseUsage(input.userId, input.clientRequestId, "image");
        throw error;
      }
    }
  }

  await reserveUsage({
    userId: input.userId,
    requestId: input.clientRequestId,
    kind: "image",
    category: "image",
    productCode,
    estimatedCostMicros: SCENE_ESTIMATE_MICROS,
  });
  try {
    const queued = await prisma.$transaction(async tx => {
      await lockWallet(tx, input.userId);
      const prior = await tx.photoRequest.findUnique({ where: { userId_clientRequestId: { userId: input.userId, clientRequestId: input.clientRequestId } } });
      if (prior) return prior;
      if (await tx.photoRequest.count({ where: { userId: input.userId, status: { in: ["queued", "running"] } } })) throw new UsageLimitError("image_concurrency_reached");
      const delivered = (await tx.photoRequest.findMany({ where: { userId: input.userId, sceneMessageId: input.sceneMessageId, status: "succeeded" },include:{generationJob:{select:{input:true}}} })).find(matchesSelection);
      if (delivered) return delivered;
    const job = await tx.generationJob.create({
      data: {
        userId: input.userId,
        // The unique key is a live pool lease. It is archived at completion.
        idempotencyKey: matchKey ? `pool:${matchKey}` : `private:${input.userId}:${input.clientRequestId}`,
        kind: "scene_image",
        requestFingerprint: createHash("sha256")
          .update(`${conversation.characterVersionId}:${JSON.stringify(sceneDefinition)}`)
          .digest("hex"),
        modelId: getCharacterConfig().imageSceneModel,
        input: {
          conversationId: conversation.id,
          sceneMessageId: sceneMessage.id,
          productCode, selectionKey, uploadedAssetId: input.uploadedAssetId, selectedMemories:selectedMemories.map(m=>m.content),
          imageSettings: {quality:getCharacterConfig().imageQuality,size:getCharacterConfig().imageSceneSize},
          primaryClientRequestId: input.clientRequestId,
          requestKind: shared ? "shared" : "private",
          sceneDefinition,
        },
        reservedCostMicros: SCENE_ESTIMATE_MICROS,
      },
    });
    return await tx.photoRequest.create({
      data: {
        userId: input.userId,
        conversationId: conversation.id,
        characterVersionId: conversation.characterVersionId,
        sceneMessageId: sceneMessage.id,
        clientRequestId: input.clientRequestId,
        quotaDate,
        requestKind: shared ? "shared" : "private",
        source: "new_generation",
        matchKey,
        sceneDefinition,
        generationJobId: job.id,
      },
    });
    });
    if (queued.clientRequestId !== input.clientRequestId) await releaseUsage(input.userId, input.clientRequestId, "image");
    return queued;
  } catch (error) {
    await releaseUsage(input.userId, input.clientRequestId, "image");
    if (matchKey && poolRaceRetry < 2 && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return enqueueSceneImage(input, poolRaceRetry + 1);
    }
    throw error;
  }
}

function imageDimensions(size: string) {
  const [width, height] = size.split("x").map(Number);
  return { width: width || 1536, height: height || 1024 };
}

export async function processSceneImageJob(jobId: string) {
  const claimed = await prisma.generationJob.updateMany({
    where: { id: jobId, status: "queued" },
    data: { status: "running", startedAt: new Date(), attempts: { increment: 1 } },
  });
  if (claimed.count !== 1) return;
  const job = await prisma.generationJob.findUniqueOrThrow({
    where: { id: jobId },
    include: { photoRequests: { where: { status: "queued" }, orderBy: { createdAt: "asc" } } },
  });
  const input = job.input as ImageJobInput;
  const primary = job.photoRequests.find((request) => request.clientRequestId === input.primaryClientRequestId) ?? job.photoRequests[0];
  if (!primary) {
    await prisma.generationJob.update({ where: { id: job.id }, data: { status: "cancelled", idempotencyKey: `archived:${job.id}`, completedAt: new Date() } });
    return;
  }

  let providerCostMicros: bigint | undefined;
  let usage: { input_tokens?: number; output_tokens?: number } | undefined;
  try {
    const conversation = await prisma.characterConversation.findFirstOrThrow({
      where: { id: primary.conversationId, userId: primary.userId, status: "active" },
      include: { worldVersion: true, characterVersion: true, messages: { where: { id: primary.sceneMessageId }, take: 1 } },
    });
    const sceneMessage = conversation.messages[0];
    if (!sceneMessage) throw new Error("scene_not_found");
    const priorUser = await prisma.characterMessage.findFirst({
      where: { conversationId: conversation.id, role: "user", sequence: { lt: sceneMessage.sequence } },
      orderBy: { sequence: "desc" },
      select: { content: true },
    });
    const config = {...getCharacterConfig(),imageSceneModel:job.modelId,...(input.imageSettings?{imageQuality:input.imageSettings.quality,imageSceneSize:input.imageSettings.size}:{})};
    const reference = conversation.characterVersion.canonicalAssetId
      ? await prisma.characterAsset.findFirst({ where: { id: conversation.characterVersion.canonicalAssetId, status: "active" } })
      : null;
    const sharedScene = input.requestKind === "shared" ? sharedSceneSchema.parse(input.sceneDefinition) : null;
    const definition = input.sceneDefinition as Record<string, unknown>;
    const previous = await prisma.photoRequest.findFirst({ where: { conversationId: conversation.id, status: "succeeded", sceneMessage: { sequence: { lt: sceneMessage.sequence } } }, orderBy: { createdAt: "desc" }, select: { sceneDefinition: true } });
    const snapshot = sharedScene ?? await extractScene({ userId: primary.userId, requestId: primary.clientRequestId, name: conversation.characterVersion.name, visualSpec: conversation.characterVersion.visualSpec,
      pinnedContext: String(definition.pinnedContext ?? [priorUser?.content, sceneMessage.content].filter(Boolean).join("\n")), previousSnapshot: previous?.sceneDefinition ?? null });
    await prisma.photoRequest.update({ where: { id: primary.id }, data: { sceneDefinition: { ...definition, snapshot } } });
    const uploaded = input.uploadedAssetId ? await personalUpload(primary.userId,input.uploadedAssetId) : undefined;
    if(uploaded&&!reference)throw Error("canonical_reference_missing");
    const bundleContent = input.productCode === "character_extra" || input.productCode === "character_letter" ? await createBundleContent({userId:primary.userId,requestId:primary.clientRequestId,kind:input.productCode,name:conversation.characterVersion.name,profile:conversation.characterVersion.profile,visualSpec:conversation.characterVersion.visualSpec,context:String(definition.pinnedContext??""),memories:input.selectedMemories??[]}) : undefined;
    let prompt = sharedScene
      ? buildSharedScenePrompt({
          characterName: conversation.characterVersion.name,
          visualSpec: conversation.characterVersion.visualSpec,
          scene: sharedScene,
        })
      : buildSceneImagePrompt({
          characterName: conversation.characterVersion.name,
          visualSpec: conversation.characterVersion.visualSpec,
          worldPremise: conversation.worldVersion.premise,
          scene: JSON.stringify(snapshot),
          compositionKey: `${conversation.id}:${sceneMessage.id}`,
          renderingStyle: reference?.promptVersion.includes("illustration") ? "illustration" : "photograph",
        });
    if(input.productCode==="scene_editorial")prompt += "\nEDITORIAL DELIVERABLE: deliberately composed magazine portrait with layered foreground/depth, intentional cinematic key/rim lighting, controlled colour palette and distinctive camera angle. Preserve canonical rendering style and face, avoid generic centered phone selfie. Native 1536x1024, never claim 4K or upscale.";
    if(uploaded)prompt += "\nPERSONAL TWO-PERSON PORTRAIT: the first reference is the fictional character; the second is the consenting user's photo. Include BOTH recognizably distinct people in a tasteful non-explicit shared scene. Preserve each identity, hair and proportions; never replace one face with the other.";
    const client = characterImageOpenAI();
    const result = reference
      ? await client.images.edit({
          model: config.imageSceneModel,
          image: uploaded ? [await toFile(Buffer.from(reference.data),"canonical.png",{type:reference.mimeType}),await toFile(Buffer.from(uploaded.data),"personal.png",{type:uploaded.mimeType})] : await toFile(Buffer.from(reference.data), "canonical.png", { type: reference.mimeType }),
          prompt: `${prompt}\nUse the attached canonical image as the character identity AND rendering-style reference. Preserve illustration versus photography, adult age, face and hair.`,
          quality: config.imageQuality as "low" | "medium" | "high",
          size: config.imageSceneSize as "1536x1024",
          output_format: "png",
        })
      : await client.images.generate({
          model: config.imageSceneModel,
          prompt,
          quality: config.imageQuality as "low" | "medium" | "high",
          size: config.imageSceneSize as "1536x1024",
          output_format: "png",
        });
    usage = result.usage;
    providerCostMicros = estimateImageCostMicros(usage?.input_tokens ?? 0, usage?.output_tokens ?? 0);
    const encoded = result.data?.[0]?.b64_json;
    if (!encoded) throw new Error("image_missing");
    const moderation = await client.moderations.create({
      model: "omni-moderation-latest",
      input: [{ type: "image_url", image_url: { url: `data:image/png;base64,${encoded}` } }],
    });
    if (!moderation.results[0] || moderation.results[0].flagged) throw new Error("image_moderation_flagged");
    const data = Buffer.from(encoded, "base64");
    const sha = createHash("sha256").update(data).digest("hex");
    // PNG IHDR records actual native output dimensions, not the requested label.
    const dimensions = data.length > 24 && data.subarray(1,4).toString() === "PNG"
      ? { width: data.readUInt32BE(16), height: data.readUInt32BE(20) } : imageDimensions(config.imageSceneSize);
    const quality = await checkSceneImage({ userId: primary.userId, requestId: primary.clientRequestId, snapshot, generated: encoded, canonical: reference ?? undefined, personal: uploaded, editorial: input.productCode === "scene_editorial", style: reference?.promptVersion.includes("illustration") ? "illustration" : "photograph" });
    await prisma.generationJob.update({ where: { id: job.id }, data: { qualityResult: { ...quality, ...(bundleContent?{bundleContent}:{}), productCode:input.productCode??"legacy", width: dimensions.width, height: dimensions.height, upscaled: false } } });
    if (!quality.sameAdultIdentity || !quality.renderingStyleMatches || !quality.wardrobeMatches || !quality.propsMatch || !quality.locationActionMatches || !quality.nonExplicit || !quality.qualityAcceptable || quality.mismatchCodes.length) throw new Error("scene_quality_failed");
    const eligibleShared = input.requestKind === "shared";
    const asset = await prisma.$transaction(async (tx) => {
      const created = await tx.characterAsset.create({
        data: {
          ownerUserId: eligibleShared ? null : primary.userId,
          worldVersionId: conversation.worldVersionId,
          characterVersionId: conversation.characterVersionId,
          kind: "scene",
          visibility: eligibleShared ? "shared" : "private",
          mimeType: "image/png",
          data,
          sha256: sha,
          ...dimensions,
          sizeBytes: data.length,
          modelId: config.imageSceneModel,
          promptVersion: CHARACTER_IMAGE_PROMPT_VERSION,
          referenceAssetId: reference?.id,
          familyId: eligibleShared ? primary.matchKey : sha,
          matchKey: eligibleShared ? primary.matchKey : null,
          eligibilityStatus: eligibleShared ? "eligible" : "ineligible",
          policyVersion: CHARACTER_POLICY_VERSION,
          approvedAt: eligibleShared ? new Date() : null,
        },
      });
      const pending = await tx.photoRequest.findMany({
        where: { generationJobId: job.id, status: "queued" },
        select: { id: true, userId: true, clientRequestId: true, source: true },
      });
      await tx.photoRequest.updateMany({
        where: { id: { in: pending.map((request) => request.id) } },
        data: { status: "succeeded", assetId: created.id, completedAt: new Date() },
      });
      await tx.photoDelivery.createMany({
        data: pending.map((request) => ({
          photoRequestId: request.id,
          userId: request.userId,
          assetId: created.id,
          familyId: created.familyId,
        })),
        skipDuplicates: true,
      });
      await tx.generationJob.update({
        where: { id: job.id },
        data: { status: "completed", idempotencyKey: input.requestKind === "shared" ? `archived:${job.id}` : job.idempotencyKey, outputAssetId: created.id, actualCostMicros: providerCostMicros, completedAt: new Date() },
      });
      for (const request of pending) await recordCharacterEvent({ eventName: "photo_delivered", userId: request.userId,
        sourceEndpointId: conversation.sourceEndpointId, worldId: conversation.worldVersion.worldId, worldVersionId: conversation.worldVersionId,
        requestId: request.clientRequestId, metadata: { source: request.source ?? "new_generation", photoRequestId: request.id } }, tx);
      return { created, pending };
    });

    for (const request of asset.pending) {
      try {
        if (request.clientRequestId === input.primaryClientRequestId) {
          await commitUsage({
            userId: request.userId,
            requestId: request.clientRequestId,
            kind: "image",
            category: "image",
            resultId: asset.created.id, modelId: config.imageSceneModel, latencyMs: job.startedAt ? Date.now()-job.startedAt.getTime() : undefined,
            imageInputTokens: usage?.input_tokens,
            imageOutputTokens: usage?.output_tokens,
            estimatedCostMicros: providerCostMicros,
          });
        } else {
          await commitQuotaOnly(request.userId, request.clientRequestId, "image");
        }
      } catch {
        // Delivery already committed. Leave the reservation for the durable
        // worker to reconcile; never relabel a delivered photo as failed.
      }
      await providerRecovered("photo");
      await recordCharacterEvent({
        eventName: "photo_delivered",
        userId: request.userId,
        sourceEndpointId: conversation.sourceEndpointId,
        worldId: conversation.worldVersion.worldId,
        worldVersionId: conversation.worldVersionId,
        requestId: request.clientRequestId,
        metadata: { source: request.source ?? "new_generation", photoRequestId: request.id },
      }).catch(() => undefined);
    }
  } catch (error) {
    const errorCode = classifyOpenAIError(error);
    await providerFailure("photo", errorCode);
    const uncertainProviderCost = providerCostMicros ?? (errorCode === "unknown" || errorCode === "timeout" ? SCENE_ESTIMATE_MICROS : undefined);
    await prisma.$transaction([
      prisma.generationJob.updateMany({
        where: { id: job.id, status: { not: "cancelled" } },
        data: {
          status: uncertainProviderCost ? "reconciliation_required" : "failed",
          idempotencyKey: input.requestKind === "shared" ? `archived:${job.id}` : job.idempotencyKey,
          errorCode,
          actualCostMicros: uncertainProviderCost ?? 0n,
          completedAt: new Date(),
        },
      }),
      prisma.photoRequest.updateMany({
        where: { generationJobId: job.id, status: { in: ["queued", "running"] } },
        data: { status: uncertainProviderCost ? "reconciliation_required" : "failed", errorCode, completedAt: new Date() },
      }),
    ]);
    const failedRequests = await prisma.photoRequest.findMany({
      where: { generationJobId: job.id, status: { in: ["failed", "reconciliation_required"] } },
      select: { id: true, userId: true, clientRequestId: true },
    });
    for (const request of failedRequests) {
      if (request.clientRequestId === input.primaryClientRequestId && uncertainProviderCost) {
        await recordProviderCostAndReleaseQuota({
          userId: request.userId,
          requestId: request.clientRequestId,
          kind: "image",
          category: "image",
          modelId: job.modelId,
          imageInputTokens: usage?.input_tokens,
          imageOutputTokens: usage?.output_tokens,
          estimatedCostMicros: uncertainProviderCost,
        });
      } else {
        await releaseUsage(request.userId, request.clientRequestId, "image");
      }
      await recordCharacterEvent({
        eventName: "photo_delivery_failed",
        userId: request.userId,
        requestId: request.clientRequestId,
        metadata: { reason: errorCode, photoRequestId: request.id },
      }).catch(() => undefined);
    }
  }
}
