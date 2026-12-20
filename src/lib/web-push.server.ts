// Minimal Web Push (RFC 8030 + RFC 8291 aes128gcm + RFC 8292 VAPID) using only WebCrypto, so it runs on Cloudflare Workers.
const enc = new TextEncoder();

// Web Crypto and fetch require non-shared buffers. These helpers allocate their own output.
type Bytes = Uint8Array<ArrayBuffer>;

export const b64uEncode = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const b64uDecode = (text: string): Bytes => {
  const p = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const raw = atob(p);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};
const concat = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

export type VapidKeys = { publicKey: string; privateKey: string };

export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey) as JsonWebKey;
  const pub = concat(new Uint8Array([4]), b64uDecode(jwk.x!), b64uDecode(jwk.y!));
  return { publicKey: b64uEncode(pub), privateKey: jwk.d! };
}

async function importEcdh(publicRaw: Bytes, privateD?: string): Promise<CryptoKey> {
  if (privateD) {
    return crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64uEncode(publicRaw.slice(1, 33)), y: b64uEncode(publicRaw.slice(33, 65)), d: privateD, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  }
  return crypto.subtle.importKey('raw', publicRaw, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
}

const hkdf = async (salt: Bytes, ikm: Bytes, info: Bytes, bits: number): Promise<Bytes> => {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bits));
};

/** RFC 8291 encryption of one message. `fixed` is only for tests (the RFC vector). */
export async function encryptPayload(
  payload: Uint8Array,
  uaPublicB64u: string,
  authSecretB64u: string,
  fixed?: { asPublic: string; asPrivate: string; salt: string },
): Promise<Bytes> {
  const uaPublic = b64uDecode(uaPublicB64u);
  const authSecret = b64uDecode(authSecretB64u);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length < 16) throw new Error('Invalid push subscription keys');
  let asPublic: Bytes; let asPrivateKey: CryptoKey;
  if (fixed) {
    asPublic = b64uDecode(fixed.asPublic);
    asPrivateKey = await importEcdh(asPublic, fixed.asPrivate);
  } else {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    asPrivateKey = pair.privateKey;
  }
  const uaKey = await importEcdh(uaPublic);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivateKey, 256));
  const ikm = await hkdf(authSecret, ecdh, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 256);
  const salt = fixed ? b64uDecode(fixed.salt) : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 128);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 96);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  if (payload.length > 3993) throw new Error('Push payload too large');
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(payload, new Uint8Array([2]))));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = 65;
  return concat(header, asPublic, cipher);
}

async function vapidHeader(endpoint: string, keys: VapidKeys, subject: string): Promise<string> {
  const aud = new URL(endpoint).origin;
  const pub = b64uDecode(keys.publicKey);
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33, 65)), d: keys.privateKey, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64uEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64uEncode(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`)));
  return `vapid t=${head}.${body}.${b64uEncode(sig)}, k=${keys.publicKey}`;
}

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushResult = { ok: boolean; status: number; gone: boolean };

export async function sendWebPush(target: PushTarget, message: unknown, keys: VapidKeys, subject: string): Promise<PushResult> {
  try {
    const url = new URL(target.endpoint);
    if (url.protocol !== 'https:') return { ok: false, status: 0, gone: true };
    const body = await encryptPayload(enc.encode(JSON.stringify(message)), target.p256dh, target.auth);
    const res = await fetch(target.endpoint, {
      method: 'POST',
      headers: { Authorization: await vapidHeader(target.endpoint, keys, subject), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' },
      body,
    });
    return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410 };
  } catch {
    return { ok: false, status: 0, gone: false };
  }
}
