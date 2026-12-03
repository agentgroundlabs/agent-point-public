"use client";

type KeyRecord = {
  browserKeyId?: string;
  privateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
};

const DATABASE = "point-character";
const STORE = "browser-keys";
const RECORD = "primary";

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function readKey() {
  const db = await openDatabase();
  return new Promise<KeyRecord | undefined>((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(RECORD);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result as KeyRecord | undefined);
  });
}

async function writeKey(value: KeyRecord) {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE, "readwrite").objectStore(STORE).put(value, RECORD);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
  });
}

function base64url(bytes: ArrayBuffer) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function createKey(): Promise<KeyRecord> {
  const keys = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  );
  const record = {
    privateKey: keys.privateKey,
    publicKeyJwk: await crypto.subtle.exportKey("jwk", keys.publicKey),
  };
  await writeKey(record);
  return record;
}

let inFlight: Promise<{ browserKeyId: string } | { authenticated: true; userId: string }> | null = null;

export function ensureCharacterAuth(publicId: string, campaign?: string) {
  if (inFlight) return inFlight;
  const run = () => authenticateCharacter(publicId, campaign);
  const operation = (typeof navigator !== "undefined" && navigator.locks)
    ? navigator.locks.request("point-character-auth", run).then((result) => result)
    : run();
  inFlight = operation;
  return operation.finally(() => { inFlight = null; });
}

async function authenticateCharacter(publicId: string, campaign?: string) {
  const current = await fetch("/api/character/auth/session", { cache: "no-store" });
  if (current.ok) return current.json() as Promise<{ authenticated: true; userId: string }>;
  if (!window.crypto?.subtle || !window.indexedDB) throw new Error("browser_key_unavailable");
  let record = (await readKey()) ?? (await createKey());
  let challengeResponse = await fetch("/api/character/auth/challenge", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(record.browserKeyId ? { browserKeyId: record.browserKeyId } : { publicId, campaign }),
  });
  if (challengeResponse.status === 404 && record.browserKeyId) {
    record = { privateKey: record.privateKey, publicKeyJwk: record.publicKeyJwk };
    await writeKey(record);
    challengeResponse = await fetch("/api/character/auth/challenge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ publicId, campaign }),
    });
  }
  if (!challengeResponse.ok) throw new Error("auth_challenge_failed");
  const challenge = (await challengeResponse.json()) as {
    challengeId: string;
    nonce: string;
    purpose: string;
    origin: string;
  };
  const message = `POINT_CHARACTER_V1\n${challenge.challengeId}\n${challenge.nonce}\n${challenge.purpose}\n${challenge.origin}`;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    record.privateKey,
    new TextEncoder().encode(message),
  );
  const response = await fetch("/api/character/auth/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      challengeId: challenge.challengeId,
      nonce: challenge.nonce,
      signature: base64url(signature),
      browserKeyId: record.browserKeyId,
      publicKeyJwk: record.browserKeyId ? undefined : record.publicKeyJwk,
      publicId: record.browserKeyId ? undefined : publicId,
      campaign: record.browserKeyId ? undefined : campaign,
    }),
  });
  if (!response.ok) throw new Error("auth_verify_failed");
  const result = (await response.json()) as { browserKeyId: string };
  record.browserKeyId = result.browserKeyId;
  await writeKey(record);
  return result;
}
