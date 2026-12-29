import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  encrypt,
  fromBase64Url,
  generateKeys,
  isPushService,
  sendPush,
  toBase64Url,
  vapidAuthorization,
} from './webpush.ts';

// RFC 8291, Appendix A.
const rfc = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPublic:
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

/** An EC P-256 key pair from its raw public key and private scalar (base64url). */
async function keyPair(publicKey: string, privateKey: string, algorithm: 'ECDH' | 'ECDSA') {
  const raw = fromBase64Url(publicKey);
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64Url(raw.slice(1, 33)),
    y: toBase64Url(raw.slice(33, 65)),
  };
  const usages: KeyUsage[] = algorithm === 'ECDH' ? ['deriveBits'] : ['sign'];
  return {
    publicKey: await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: algorithm, namedCurve: 'P-256' },
      true,
      algorithm === 'ECDH' ? [] : ['verify'],
    ),
    privateKey: await crypto.subtle.importKey(
      'jwk',
      { ...jwk, d: privateKey },
      { name: algorithm, namedCurve: 'P-256' },
      true,
      usages,
    ),
  } as CryptoKeyPair;
}

test('encrypts as in the example of RFC 8291', async () => {
  const body = await encrypt(
    new TextEncoder().encode(rfc.plaintext),
    {
      endpoint: 'https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV',
      p256dh: rfc.uaPublic,
      auth: rfc.authSecret,
    },
    { salt: fromBase64Url(rfc.salt), local: await keyPair(rfc.asPublic, rfc.asPrivate, 'ECDH') },
  );
  assert.equal(toBase64Url(body), rfc.body);
});

test('a device can decrypt what was encrypted for it', async () => {
  const device = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const p256dh = toBase64Url(
    new Uint8Array(await crypto.subtle.exportKey('raw', device.publicKey)),
  );
  const auth = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  const text = JSON.stringify({ notification: { title: 'Décembre terminé', body: '182,40 €' } });
  const body = await encrypt(new TextEncoder().encode(text), {
    endpoint: 'https://push.example.test/1',
    p256dh,
    auth,
  });
  assert.equal(await decrypt(body, device, auth), text);
});

test('sends only to the push services of the browsers', async (t) => {
  for (const endpoint of [
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://web.push.apple.com/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ]) {
    assert.ok(isPushService(endpoint), endpoint);
  }
  for (const endpoint of [
    'http://fcm.googleapis.com/abc',
    'https://fcm.googleapis.com:8443/abc',
    'https://fcm.googleapis.com@example.test/abc',
    'https://fcm.googleapis.com.example.test/abc',
    'https://evilpush.apple.com/abc',
    'https://localhost/abc',
    'https://169.254.169.254/latest',
    'nonsense',
  ]) {
    assert.ok(!isPushService(endpoint), endpoint);
  }

  const fetched = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(null, { status: 201 }),
  );
  const keys = await generateKeys();
  const device = { p256dh: rfc.uaPublic, auth: rfc.authSecret };
  await assert.rejects(
    sendPush({ ...device, endpoint: 'https://localhost/abc' }, '{}', keys, 'https://example.test/'),
  );
  assert.equal(fetched.mock.callCount(), 0);

  const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
  assert.equal(await sendPush({ ...device, endpoint }, '{}', keys, 'https://example.test/'), 201);
  const init = (fetched.mock.calls[0].arguments as unknown as [string, RequestInit])[1];
  assert.equal(init.redirect, 'manual', 'redirections are not followed');
  assert.ok(init.signal, 'the wait is limited');
});

test('signs a VAPID token for the push service', async () => {
  const keys = await generateKeys();
  const now = Date.UTC(2026, 11, 5, 8);
  const header = await vapidAuthorization(
    'https://fcm.googleapis.com/fcm/send/abc',
    keys,
    'https://example.test/',
    now,
  );
  const match = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
  assert.ok(match, header);
  const [, head, claims, signature, k] = match;
  assert.equal(k, keys.publicKey);
  assert.equal(fromBase64Url(k).length, 65);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(fromBase64Url(head))), {
    typ: 'JWT',
    alg: 'ES256',
  });
  assert.deepEqual(JSON.parse(new TextDecoder().decode(fromBase64Url(claims))), {
    aud: 'https://fcm.googleapis.com',
    exp: now / 1000 + 12 * 3600,
    sub: 'https://example.test/',
  });
  const publicKey = await crypto.subtle.importKey(
    'raw',
    fromBase64Url(keys.publicKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  assert.ok(
    await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      fromBase64Url(signature),
      new TextEncoder().encode(`${head}.${claims}`),
    ),
  );
});

/** What the browser does on receiving a push message (RFC 8291 §3.4, RFC 8188). */
async function decrypt(body: Uint8Array, device: CryptoKeyPair, auth: string): Promise<string> {
  const salt = body.slice(0, 16);
  const idLength = body[20];
  const asPublic = body.slice(21, 21 + idLength);
  const cipher = body.slice(21 + idLength);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', device.publicKey));
  const sender = await crypto.subtle.importKey(
    'raw',
    asPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: sender }, device.privateKey, 256),
  );
  const hmac = async (key: Uint8Array, data: Uint8Array) =>
    new Uint8Array(
      await crypto.subtle.sign(
        'HMAC',
        await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, [
          'sign',
        ]),
        data,
      ),
    );
  const bytes = (text: string, ...rest: Uint8Array[]) => {
    const head = new TextEncoder().encode(text);
    const all = new Uint8Array(head.length + rest.reduce((s, r) => s + r.length, 0) + 1);
    all.set(head);
    let offset = head.length;
    for (const part of rest) {
      all.set(part, offset);
      offset += part.length;
    }
    all[offset] = 1;
    return all;
  };
  const ikm = await hmac(
    await hmac(fromBase64Url(auth), shared),
    bytes('WebPush: info\0', uaPublic, asPublic),
  );
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, bytes('Content-Encoding: aes128gcm\0'))).slice(0, 16);
  const nonce = (await hmac(prk, bytes('Content-Encoding: nonce\0'))).slice(0, 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher),
  );
  assert.equal(plain.at(-1), 2, 'last record delimiter');
  return new TextDecoder().decode(plain.slice(0, -1));
}
