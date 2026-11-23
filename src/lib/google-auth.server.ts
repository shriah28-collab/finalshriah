// Google service-account sign-in (no OAuth popup). The key JSON lives in the Cloudflare secret
// GOOGLE_SERVICE_ACCOUNT_JSON. The spreadsheet must be shared with the service account's email (Editor).
type ServiceAccount = { client_email: string; private_key: string; project_id?: string };

export function readServiceAccount(): ServiceAccount | null {
  const raw = process.env['GOOGLE_SERVICE_ACCOUNT_JSON'];
  if (!raw) return null;
  try {
    const json = JSON.parse(raw);
    if (typeof json.client_email === 'string' && typeof json.private_key === 'string') return { client_email: json.client_email, private_key: json.private_key.replace(/\\n/g, '\n'), project_id: typeof json.project_id === 'string' ? json.project_id : undefined };
  } catch { /* fall through */ }
  return null;
}

export function serviceAccountProject(): string | null { return readServiceAccount()?.project_id ?? null; }

export function serviceAccountEmail(): string | null { return readServiceAccount()?.client_email ?? null; }

const b64url = (input: ArrayBuffer | string) => {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

let cached: { token: string; expires: number } | null = null;

export async function getGoogleAccessToken(): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const account = readServiceAccount();
  if (!account) throw new Error('Google service account is not configured (secret GOOGLE_SERVICE_ACCOUNT_JSON).');
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const pem = account.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${b64url(signature)}` }),
    signal: AbortSignal.timeout(15000),
  });
  const json = await response.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !json.access_token) throw new Error(`Google sign-in failed: ${json.error_description ?? response.status}`);
  cached = { token: json.access_token, expires: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return cached.token;
}
