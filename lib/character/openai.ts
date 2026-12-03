import OpenAI from "openai";

export function characterOpenAI() {
  if (!process.env.OPENAI_API_KEY) throw new Error("openai_key_missing");
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 30_000, maxRetries: 0 });
}

export function characterImageOpenAI() {
  if (!process.env.OPENAI_API_KEY) throw new Error("openai_key_missing");
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 180_000, maxRetries: 0 });
}

export function classifyOpenAIError(error: unknown) {
  if (!(error instanceof Error)) return "unknown";
  if (error.message === "image_moderation_flagged") return "policy_blocked";
  const value = error as Error & { status?: number; code?: string };
  if (value.status === 401) return "invalid_key";
  if (value.status === 403) return "model_access_denied";
  if (value.status === 429) return value.code === "insufficient_quota" ? "billing_or_quota" : "rate_limited";
  if (value.status === 400) return "invalid_parameters";
  if (value.status && value.status >= 500) return "provider_unavailable";
  if (value.name.includes("Timeout") || value.name === "AbortError") return "timeout";
  return "unknown";
}
