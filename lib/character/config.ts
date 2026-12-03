export const CHARACTER_TERMS_VERSION = "character-terms-v1";
export const CHARACTER_POLICY_VERSION = "character-policy-v1";
export const CHARACTER_WORLD_SCHEMA_VERSION = 1;
export const CHARACTER_PROMPT_VERSION = "character-chat-living-voice-v3";
export const CHARACTER_IMAGE_PROMPT_VERSION = "character-image-romance-style-v4";
export const CHARACTER_QUALITY_POLICY_VERSION = "character-quality-v1";
export const CHARACTER_SESSION_COOKIE = "point_character_session";

function intFromEnv(name: string, fallback: number) {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function floatFromEnv(name: string, fallback: number) {
  const value = Number.parseFloat(process.env[name] ?? "");
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function getCharacterConfig() {
  const textModel = process.env.OPENAI_TEXT_MODEL?.trim() || "gpt-6-luna";
  const configuredTextFallback =
    process.env.OPENAI_TEXT_FALLBACK_MODEL?.trim() || "gpt-6.1-sol";

  return {
    textModel,
    textFallbackModel: configuredTextFallback === textModel ? undefined : configuredTextFallback,
    worldModel: process.env.OPENAI_WORLD_MODEL?.trim() || "gpt-6.1-sol",
    visionModel: process.env.OPENAI_VISION_MODEL?.trim() || "gpt-6-luna",
    imageModel: process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-2.5-sunburst",
    imageSceneModel:
      process.env.OPENAI_IMAGE_SCENE_MODEL?.trim() || "gpt-image-2.5-sunburst",
    basicContextChars: Math.min(24000, Math.max(2000, intFromEnv("CHAT_BASIC_CONTEXT_CHARS", 8000))),
    immersiveContextChars: Math.min(32000, Math.max(4000, intFromEnv("CHAT_IMMERSIVE_CONTEXT_CHARS", 12000))),
    basicOutputTokens: Math.min(2400, Math.max(500, intFromEnv("CHAT_BASIC_OUTPUT_TOKENS", 1400))),
    immersiveOutputTokens: Math.min(3200, Math.max(700, intFromEnv("CHAT_IMMERSIVE_OUTPUT_TOKENS", 1800))),
    imageQuality: process.env.OPENAI_IMAGE_QUALITY?.trim() || "high",
    imageCardSize: process.env.OPENAI_IMAGE_CARD_SIZE?.trim() || "1024x1536",
    imageSceneSize: process.env.OPENAI_IMAGE_SCENE_SIZE?.trim() || "1536x1024",
    paymentsEnabled: process.env.PAYMENT_ENABLED === "true" || process.env.PAYMENTS_ENABLED === "true",
    experimentMode: process.env.APP_EXPERIMENT_MODE !== "false",
    messagesPerDay: intFromEnv("TRIAL_MESSAGES_PER_USER_PER_DAY", 50),
    imagesPerDay: intFromEnv("TRIAL_IMAGES_PER_USER_PER_DAY", 3),
    trialPointsPerDay: intFromEnv("TRIAL_POINTS_PER_DAY", 300),
    imagePoints: intFromEnv("TRIAL_IMAGE_POINTS", 100),
    imageConcurrency: Math.max(1, intFromEnv("IMAGE_CONCURRENCY", 1)),
    imageQualityRetryLimit: Math.min(1, intFromEnv("IMAGE_QUALITY_RETRY_LIMIT", 1)),
    dailyBudgetUsd: floatFromEnv("AI_DAILY_BUDGET_USD", 7),
    monthlyBudgetUsd: floatFromEnv("AI_MONTHLY_BUDGET_USD", 200),
    dailyContentBudgetUsd: floatFromEnv("AI_DAILY_CONTENT_BUDGET_USD", 2),
    sessionHours: Math.max(1, intFromEnv("CHARACTER_SESSION_HOURS", 24 * 30)),
  } as const;
}

export type CharacterConfig = ReturnType<typeof getCharacterConfig>;
