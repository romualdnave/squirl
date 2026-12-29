// Web Push (RFC 8030) with message encryption (RFC 8291, aes128gcm of
// RFC 8188) and VAPID (RFC 8292), on WebCrypto alone: the same code runs in
// the Edge Function (Deno) and in the tests (Node).

/** A device's subscription, as the browser gives it. Keys are base64url. */
export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** The sender's VAPID key pair: the public key raw and base64url, the private one as a JWK. */
export interface PushKeys {
  publicKey: string;
  privateKey: JsonWebKey;
}

const encoder = new TextEncoder();

/**
 * The browsers' push services: Google (Chrome, Edge on Android, Samsung
 * Internet), Apple, Mozilla and Microsoft. The database refuses any other
 * address too (push_subscriptions_endpoint_service).
 */
const services =
  /^(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;

/** Whether an address is one of a browser's push service, over https. */
export function isPushService(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      services.test(url.hostname)
    );
  } catch {
    return false;
  }
}

/** How long a push service may take to answer, in milliseconds. */
export const sendTimeout = 10_000;

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function concat(...parts: (Uint8Array | number[])[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const imported = await crypto.subtle.importKey(
    'raw',
    key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', imported, data));
}

/** A new VAPID key pair. */
export async function generateKeys(): Promise<PushKeys> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return {
    publicKey: toBase64Url(raw),
    privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
  };
}

/**
 * The Authorization header of a push request: a token signed with the
 * sender's private key, for the push service of the endpoint, valid 12 hours.
 * `subject` is a contact for the push service (https or mailto URL).
 */
export async function vapidAuthorization(
  endpoint: string,
  keys: PushKeys,
  subject: string,
  now = Date.now(),
): Promise<string> {
  const json = (value: unknown) => toBase64Url(encoder.encode(JSON.stringify(value)));
  const unsigned =
    json({ typ: 'JWT', alg: 'ES256' }) +
    '.' +
    json({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject });
  const { kty, crv, x, y, d } = keys.privateKey;
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty, crv, x, y, d },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  // WebCrypto signs in the r || s form that JWS expects.
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(unsigned)),
  );
  return `vapid t=${unsigned}.${toBase64Url(signature)}, k=${keys.publicKey}`;
}

/** Fixed inputs, for the test vector of RFC 8291 only. */
export interface EncryptionSeed {
  salt: Uint8Array;
  local: CryptoKeyPair;
}

/** Encrypts a payload for one device, as a single aes128gcm record. */
export async function encrypt(
  payload: Uint8Array,
  subscription: Subscription,
  seed?: EncryptionSeed,
): Promise<Uint8Array> {
  const uaPublic = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);
  const salt = seed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const local =
    seed?.local ??
    ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));

  const uaKey = await crypto.subtle.importKey(
    'raw',
    uaPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256),
  );

  // RFC 8291 §3.4: combine the shared secret with the authentication secret.
  const prkKey = await hmac(authSecret, shared);
  const ikm = await hmac(
    prkKey,
    concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic, [1]),
  );
  // RFC 8188 §2.2: content encryption key and nonce.
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(encoder.encode('Content-Encoding: aes128gcm\0'), [1]))).slice(
    0,
    16,
  );
  const nonce = (await hmac(prk, concat(encoder.encode('Content-Encoding: nonce\0'), [1]))).slice(
    0,
    12,
  );

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // A single, last record: the payload followed by the delimiter 0x02.
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, [2])),
  );

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

/**
 * Sends a payload to a device and returns the push service's status: 201 when
 * accepted, 404 or 410 when the subscription no longer exists. Redirections are
 * not followed.
 */
export async function sendPush(
  subscription: Subscription,
  payload: string,
  keys: PushKeys,
  subject: string,
  options: { ttl?: number; urgency?: 'normal' | 'high' } = {},
): Promise<number> {
  if (!isPushService(subscription.endpoint)) {
    throw new Error('not a push service');
  }
  const body = await encrypt(encoder.encode(payload), subscription);
  const response = await fetch(subscription.endpoint, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(sendTimeout),
    headers: {
      Authorization: await vapidAuthorization(subscription.endpoint, keys, subject),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(options.ttl ?? 24 * 3600),
      Urgency: options.urgency ?? 'normal',
    },
    body,
  });
  await response.body?.cancel();
  return response.status;
}
