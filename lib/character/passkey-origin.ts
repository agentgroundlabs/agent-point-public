// Railway's reverse proxy can make NextRequest.nextUrl look like localhost.
// WebAuthn must use the browser's stable public origin, not that internal URL.
export function characterPasskeyOrigin(requestUrl: URL, configuredOrigin = process.env.POINT_PUBLIC_ORIGIN) {
  if (!configuredOrigin?.trim()) {
    return { origin: requestUrl.origin, rpId: requestUrl.hostname };
  }

  const publicUrl = new URL(configuredOrigin.trim());
  if (
    publicUrl.protocol !== "https:" ||
    publicUrl.username || publicUrl.password ||
    publicUrl.pathname !== "/" || publicUrl.search || publicUrl.hash
  ) throw new Error("invalid_public_origin");
  return { origin: publicUrl.origin, rpId: publicUrl.hostname };
}
