import { z } from "zod";

export const publicJwkSchema = z
  .object({
    kty: z.literal("EC"),
    crv: z.literal("P-256"),
    x: z.string().min(20).max(200),
    y: z.string().min(20).max(200),
    ext: z.boolean().optional(),
    key_ops: z.array(z.string()).optional(),
    d: z.never().optional(),
  })
  .strict();

export const authChallengeRequestSchema = z
  .object({
    browserKeyId: z.string().cuid().optional(),
    publicId: z.string().regex(/^ep_[A-Za-z0-9_-]{8,12}$/).optional(),
    campaign: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export const authVerifyRequestSchema = z
  .object({
    challengeId: z.string().uuid(),
    nonce: z.string().min(20).max(200),
    signature: z.string().min(20).max(300),
    browserKeyId: z.string().cuid().optional(),
    publicKeyJwk: publicJwkSchema.optional(),
    publicId: z.string().regex(/^ep_[A-Za-z0-9_-]{8,12}$/).optional(),
    campaign: z.string().trim().min(1).max(80).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (!value.browserKeyId && !value.publicKeyJwk) {
      context.addIssue({ code: "custom", message: "public_key_required" });
    }
    if (!value.browserKeyId && !value.publicId) {
      context.addIssue({ code: "custom", message: "public_id_required" });
    }
  });

export const activationRequestSchema = z
  .object({
    publicId: z.string().regex(/^ep_[A-Za-z0-9_-]{8,12}$/),
    roomConfirmation: z.string().trim().min(1).max(30),
    termsAccepted: z.literal(true),
    termsVersion: z.string().min(1).max(60),
  })
  .strict();

export const createConversationSchema = z
  .object({
    worldVersionId: z.string().cuid(),
    clientRequestId: z.string().uuid(),
  })
  .strict();

export const messageRequestSchema = z
  .object({
    content: z.string().trim().min(1).max(500),
    mode: z.enum(["basic", "immersive"]).optional(),
    bundleUsageId:z.string().cuid().optional(),
    clientRequestId: z.string().uuid(),
  })
  .strict();

export const conversationActionSchema = z
  .object({
    action: z.literal("rewind"),
    clientRequestId: z.string().uuid(),
  })
  .strict();

export const characterReplySchema = z
  .object({
    reply: z.string().trim().min(1).max(350),
    replyMode: z.enum(["everyday", "comfort", "flirt", "tease", "story_reveal"]),
    replySuggestions: z.array(z.string().trim().min(1).max(80)).length(2),
    sceneCompleted: z.boolean(),
    summary: z.string().trim().min(1).max(1200),
    relationshipState: z.object({
      trust: z.number().int().min(-5).max(5),
      tension: z.number().int().min(-5).max(5),
      openThreads: z.array(z.string().trim().min(1).max(100)).max(5),
    }).strict(),
  })
  .strict();

export const imageRequestSchema = z
  .object({
    conversationId: z.string().cuid(),
    sceneMessageId: z.string().cuid(),
    clientRequestId: z.string().uuid(),
    requestKind: z.enum(["button", "inline"]).default("button"),
    productCode: z.enum(["scene_illustration", "scene_photo", "scene_editorial", "scene_with_me", "character_extra", "character_letter"]).optional(),
    uploadedAssetId:z.string().cuid().optional(),
    memoryIds:z.array(z.string().cuid()).max(3).optional(),
    priceVersion: z.string().max(80).optional(),
  })
  .strict();

export const characterEventNames = [
  "qr_landing",
  "browser_activated",
  "world_impression",
  "world_open",
  "first_reply",
  "turn_completed",
  "scene_completed",
  "world_saved",
  "image_requested",
  "image_delivered",
  "trial_usage_committed",
  "quota_reached",
  "image_quality_rated",
  "generation_failed",
  "content_hidden",
  "content_reported",
  "personalization_changed",
  "character_activation_start",
  "character_endpoint_activated",
  "character_presence_verified",
  "character_terms_accepted",
  "character_entitlement_granted",
  "character_chat_started",
  "character_return_after_checkout",
  "character_entitlement_revoked",
  "conversation_milestone",
  "world_selected",
  "reply_suggestion_used",
  "photo_action_clicked",
  "preset_image_viewed",
  "preset_image_expanded",
  "pricing_intent_selected", "chat_mode_selected", "topup_viewed", "topup_intent",
  "episode_zero_completed",
  "character_reply_reacted",
] as const;

export const pilotClientEventSchema = z.object({
  occurredAt: z.string().datetime().optional(),
  eventId: z.string().uuid(),
  eventName: z.enum([
    "world_selected",
    "reply_suggestion_used",
    "photo_action_clicked",
    "preset_image_viewed",
    "preset_image_expanded",
    "pricing_intent_selected", "chat_mode_selected", "topup_viewed", "topup_intent",
    "episode_zero_completed",
    "character_reply_reacted",
  ]),
  worldId: z.string().cuid(),
  worldVersionId: z.string().cuid(),
  variantId: z.string().cuid().optional(),
  metadata: z.object({
  chatMode: z.enum(["basic", "immersive"]).optional(),
  productCode: z.enum(["chat_basic", "chat_immersive", "scene_illustration", "scene_photo", "points_3000", "points_5000", "points_10000"]).optional(),

    imageIndex: z.number().int().min(1).max(10).optional(),
    source: z.enum(["story", "photo_action", "preset", "generated"]).optional(),
    option: z.enum(["monthly_4900", "story_1900", "free_only"]).optional(),
    replyMode: z.enum(["everyday", "comfort", "flirt", "tease", "story_reveal"]).optional(),
    reaction: z.enum(["like", "more_like_this", "not_for_me"]).optional(),
  }).strict().default({}),
}).strict();

export const characterEventRequestSchema = z
  .object({
    eventId: z.string().uuid(),
    eventName: z.enum(characterEventNames),
    occurredAt: z.string().datetime(),
    sessionId: z.string().uuid().optional(),
    sourceEndpointId: z.string().cuid().optional(),
    worldId: z.string().cuid().optional(),
    worldVersionId: z.string().cuid().optional(),
    variantId: z.string().cuid().optional(),
    experimentId: z.string().cuid().optional(),
    assignmentId: z.string().cuid().optional(),
    requestId: z.string().uuid().optional(),
    metadata: z
      .object({
        position: z.number().int().min(0).max(20).optional(),
        source: z.enum(["room", "return", "feed", "conversation"]).optional(),
        reason: z.enum(["not_interested", "seen_too_often", "other"]).optional(),
        rating: z.number().int().min(1).max(5).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const reportRequestSchema = z
  .object({
    conversationId: z.string().cuid().optional(),
    category: z.enum(["unsafe", "copyright", "broken", "other"]),
  })
  .strict();

export const preferenceRequestSchema = z
  .object({
    mood: z.enum(["bright", "calm", "tense"]).optional(),
    romance: z.enum(["low", "balanced", "high"]).optional(),
    pace: z.enum(["slow", "balanced", "fast"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);
