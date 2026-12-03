import { createHash, randomBytes, timingSafeEqual, webcrypto } from "node:crypto";

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

export function safeHashEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function canonicalAuthMessage(input: {
  challengeId: string;
  nonce: string;
  purpose: string;
  origin: string;
}) {
  return `POINT_CHARACTER_V1\n${input.challengeId}\n${input.nonce}\n${input.purpose}\n${input.origin}`;
}

export async function verifyBrowserSignature(input: {
  publicKeyJwk: JsonWebKey;
  signature: string;
  message: string;
}) {
  const key = await webcrypto.subtle.importKey(
    "jwk",
    input.publicKeyJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  return webcrypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    Buffer.from(input.signature, "base64url"),
    new TextEncoder().encode(input.message),
  );
}
