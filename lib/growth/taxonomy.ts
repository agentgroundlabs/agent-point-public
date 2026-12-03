import { z } from "zod";

export const ANALYTICS_VERSION = "growth-v2";
export const METRICS_VERSION = "growth-kst-v2";
export const features = ["landing", "character", "fortune", "compatibility", "photo", "support"] as const;
export const clientNames = ["visit", "feature_exposed", "feature_selected", "form_viewed", "result_viewed", "active_time", "world_impression", "support_viewed", "view_exit", "session_end"] as const;
export const domainNames = ["world_selected", "guest_created", "browser_activated", "world_open", "character_chat_started", "turn_completed", "first_reply", "scene_completed", "conversation_milestone", "sustained_conversation", "character_returned", "reply_suggestion_used", "photo_action_clicked", "photo_requested", "photo_delivered", "photo_delivery_failed", "preset_image_viewed", "preset_image_expanded", "pricing_intent_selected", "chat_mode_selected", "topup_viewed", "topup_intent", "episode_zero_completed", "character_reply_reacted", "personalization_changed", "intent_survey_shown", "intent_survey_answered", "intent_survey_dismissed", "image_requested", "image_delivered", "generation_failed"] as const;
export const eventNames = [...clientNames, ...domainNames, "requested", "succeeded", "failed", "limit", "submitted", "first_token", "conversation_deleted", "account_deleted"] as const;
export const eventNameSchema = z.enum(eventNames);
const id = z.string().min(1).max(150).regex(/^[a-zA-Z0-9_:-]+$/);
const code = z.string().max(64).regex(/^[a-z][a-z0-9_]*$/);
// Closed metadata contract: never accept messages, prompts, birth inputs, URL queries or arbitrary text.
export const metadataSchema = z.object({
  seconds: z.number().int().min(0).max(15).optional(), position: z.number().int().min(0).max(100).optional(),
  rankingVersion: z.literal("exposure-bayes-v1").optional(), code: code.optional(), reason: code.optional(),
  source: z.enum(["story", "photo_action", "preset", "generated", "endpoint", "return", "feed", "conversation", "new_generation", "shared_pool", "existing", "shared", "private_generation"]).optional(),
  option: z.enum(["monthly_4900", "story_1900", "free_only"]).optional(),
  chatMode: z.enum(["basic", "immersive"]).optional(),
  productCode: z.enum(["chat_basic", "chat_immersive", "scene_illustration", "scene_photo", "points_3000", "points_5000", "points_10000"]).optional(),
  replyMode: z.enum(["everyday", "comfort", "flirt", "tease", "story_reveal"]).optional(),
  reaction: z.enum(["like", "more_like_this", "not_for_me"]).optional(),
  imageIndex: z.number().int().min(1).max(10).optional(), turnCount: z.number().int().min(0).max(10000).optional(),
  photoRequestId: id.optional(), conversationId: id.optional(),
  category: z.enum(["account", "photo", "conversation", "other", "bug", "billing", "recovery", "feedback", "usage", "safety", "privacy"]).optional(),
  surveyVersion: z.enum(["intent-v2", "intent-price-v3"]).optional(), kind: z.enum(["chat_20", "photo_3"]).optional(),
  revision: z.number().int().min(0).optional(), dismissed: z.boolean().optional(),
  chatOption: z.enum(["monthly_4900", "story_1900", "immersive_50", "bundle_350", "free_only"]).nullable().optional(),
  photoOption: z.enum(["paid_more", "depends_on_price", "scene_100_300", "lower_price", "free_only"]).nullable().optional(),
  completedTurns: z.number().int().min(0).optional(), deliveredPhotosToday: z.number().int().min(0).optional(),
  messageCount: z.number().int().min(0).optional(), conversationCount: z.number().int().min(0).optional(),
  deliveredPhotos: z.number().int().min(0).optional(), startedConversations: z.number().int().min(0).optional(),
}).strict();
export const telemetrySchema = z.object({
  eventId: z.string().uuid(), occurredAt: z.string().datetime().optional(), sessionId: z.string().uuid(), publicId: z.string().regex(/^ep_[A-Za-z0-9_-]{8,12}$/),
  name: z.enum(clientNames), feature: z.enum(["landing", "character", "fortune", "compatibility", "support"]),
  worldVersionId: z.string().cuid().optional(),
  metadata: z.object({ seconds: z.number().int().min(0).max(15).optional(), position: z.number().int().min(0).max(100).optional() }).strict().default({}),
  qa: z.boolean().optional(),
}).strict().superRefine((e, ctx) => {
  if (e.metadata.seconds !== undefined && e.name !== "active_time") ctx.addIssue({ code: "custom", message: "seconds_only_for_activity" });
  if (["world_impression", "world_selected"].includes(e.name) && (e.feature !== "character" || !e.worldVersionId)) ctx.addIssue({ code: "custom", message: "world_required" });
  if (["form_viewed", "result_viewed"].includes(e.name) && !["fortune", "compatibility"].includes(e.feature)) ctx.addIssue({ code: "custom", message: "form_feature_required" });
});
export function isValueEvent(e: { name: string; feature: string; authority: string }) {
  return e.authority === "server" && (e.name === "turn_completed" || e.name === "photo_delivered" || (e.name === "succeeded" && ["fortune", "compatibility"].includes(e.feature)));
}

export function clientEventTime(value?: string, now = new Date()) {
  const at = value ? new Date(value) : now;
  if (!Number.isFinite(at.getTime()) || at.getTime() < now.getTime() - 15 * 60_000 || at.getTime() > now.getTime() + 30_000) throw new Error("event_time_out_of_range");
  return new Date(Math.min(at.getTime(), now.getTime()));
}
