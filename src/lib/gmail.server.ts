// Sends email straight through the Gmail API using your own Google account.
// No third-party gateway. Needs these Cloudflare secrets:
//   GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GMAIL_REFRESH_TOKEN
// Optional variable: GMAIL_SENDER (defaults to shriah28@gmail.com).

const DEFAULT_SENDER = "shriah28@gmail.com";

let cached: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const refresh = process.env.GMAIL_REFRESH_TOKEN;
  if (!id || !secret || !refresh) throw new Error("Gmail is not configured");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: "refresh_token" }),
  });
  if (!res.ok) throw new Error(`Gmail sign-in failed (${res.status})`);
  const j: any = await res.json();
  cached = { token: j.access_token as string, exp: Date.now() + Number(j.expires_in ?? 3000) * 1000 };
  return cached.token;
}

function encodeHeader(s: string): string {
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  const bytes = new TextEncoder().encode(s);
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  return `=?UTF-8?B?${btoa(bin)}?=`;
}

function base64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function gmailConfigured(): boolean {
  return !!(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET && process.env.GMAIL_REFRESH_TOKEN);
}

export async function sendGmail(args: { to: string; subject: string; html: string }): Promise<{ ok: boolean; error?: string }> {
  if (!gmailConfigured()) return { ok: false, error: "Gmail is not configured" };
  const sender = process.env.GMAIL_SENDER || DEFAULT_SENDER;
  const mime = [
    `From: ${sender}`,
    `To: ${args.to}`,
    `Subject: ${encodeHeader(args.subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "",
    args.html,
  ].join("\r\n");
  try {
    const token = await accessToken();
    const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ raw: base64Url(mime) }),
    });
    if (!r.ok) {
      if (r.status === 401) cached = null;
      console.warn("[gmail] delivery failed", r.status);
      return { ok: false, error: `Email provider rejected delivery (${r.status})` };
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || "fetch failed" };
  }
}
