export type ModelRoute = {
  primary: string;
  fallback?: string;
};

type ModelError = Error & {
  status?: number;
  code?: string;
};

const retryableStatuses = new Set([408, 409, 429, 500, 502, 503, 504]);
const retryableCodes = new Set([
  "ECONNABORTED",
  "ECONNRESET",
  "ENETUNREACH",
  "ETIMEDOUT",
]);

export function getPointModelRoute(
  env: Record<string, string | undefined> = process.env,
): ModelRoute {
  const primary = env.POINT_AI_MODEL?.trim() || "gpt-5.6-terra";
  const configuredFallback =
    env.POINT_AI_FALLBACK_MODEL?.trim() || "gpt-5.6-luna";

  return {
    primary,
    fallback: configuredFallback === primary ? undefined : configuredFallback,
  };
}

export function isRetryableModelError(error: unknown) {
  if (!(error instanceof Error)) return false;
  const modelError = error as ModelError;
  if (["insufficient_quota", "billing_hard_limit_reached"].includes(modelError.code ?? "")) return false;
  if (modelError.status && retryableStatuses.has(modelError.status)) return true;
  if (modelError.code && retryableCodes.has(modelError.code)) return true;
  return ["AbortError", "APIConnectionError", "APIConnectionTimeoutError"].includes(error.name);
}

export async function runWithModelFallback<T>(
  route: ModelRoute,
  operation: (model: string) => Promise<T>,
): Promise<{ value: T; model: string; fallbackUsed: boolean }> {
  try {
    return {
      value: await operation(route.primary),
      model: route.primary,
      fallbackUsed: false,
    };
  } catch (error) {
    if (!route.fallback || !isRetryableModelError(error)) throw error;
    return {
      value: await operation(route.fallback),
      model: route.fallback,
      fallbackUsed: true,
    };
  }
}
