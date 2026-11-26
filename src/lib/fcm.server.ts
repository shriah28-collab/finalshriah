// Native app push (Firebase Cloud Messaging HTTP v1) for the Android app. Runs on Cloudflare Workers with WebCrypto only.
// The Firebase service-account key lives in the Cloudflare secret FIREBASE_SERVICE_ACCOUNT_JSON.
type Account = { client_email: string; private_key: string; project_id: string };

export function readFirebaseAccount(): Account | null {
  const raw = process.env['FIREBASE_SERVICE_ACCOUNT_JSON'];
  if (!raw) return null;
  try {
    const j = JSON.parse(raw);
    if (typeof j.client_email === 'string' && typeof j.private_key === 'string' && typeof j.project_id === 'string') return { client_email: j.client_email, private_key: j.private_key.replace(/\\n/g, '\n'), project_id: j.project_id };
  } catch { /* not configured */ }
  return null;
}

const b64url = (input: ArrayBuffer | string) => {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

let cached: { token: string; expires: number } | null = null;
async function accessToken(a: Account): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const pem = a.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), c => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${b64url(sig)}` }),
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!r.ok || !j.access_token) throw new Error(`Firebase sign-in failed: ${j.error_description ?? r.status}`);
  cached = { token: j.access_token, expires: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return cached.token;
}

export type FcmResult = { ok: boolean; gone: boolean; error?: string };

/** Sends one message to one phone. `gone` = the token is dead and should be removed. */
export async function sendFcm(token: string, msg: { title: string; body: string; url?: string; tag?: string }): Promise<FcmResult> {
  const account = readFirebaseAccount();
  if (!account) return { ok: false, gone: false, error: 'not configured' };
  try {
    const bearer = await accessToken(account);
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: {
        token,
        notification: { title: msg.title, body: msg.body },
        data: { url: msg.url ?? '/', tag: msg.tag ?? '' },
        android: { priority: 'HIGH', notification: { icon: 'ic_stat_notify', color: '#1F6F78', channel_id: 'erp-alerts', tag: msg.tag || undefined, sound: 'default' } },
      } }),
      signal: AbortSignal.timeout(15000),
    });
    if (r.ok) return { ok: true, gone: false };
    const text = await r.text();
    return { ok: false, gone: r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT.*token/i.test(text), error: `${r.status} ${text.slice(0, 160)}` };
  } catch (e) {
    return { ok: false, gone: false, error: e instanceof Error ? e.message : String(e) };
  }
}
