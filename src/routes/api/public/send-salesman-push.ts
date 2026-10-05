// Sends FCM v1 push to a specific salesman for a freshly created
// salesman_notifications row. Verifies the notification exists AND was
// created within the last 5 minutes (anti-abuse).
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const Route = createFileRoute("/api/public/send-salesman-push")({
  server: {
    handlers: {
      OPTIONS: async () =>
        new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type",
          },
        }),
      POST: async ({ request }) => {
        const cors = {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        };
        try {
          const body = (await request.json().catch(() => ({}))) as {
            notificationIds?: string[];
          };
          const ids = Array.isArray(body.notificationIds)
            ? body.notificationIds.filter((x) => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 500)
            : [];
          if (ids.length === 0) {
            return new Response(JSON.stringify({ error: "No ids" }), { status: 400, headers: cors });
          }

          const { data: rows, error } = await supabaseAdmin
            .from("salesman_notifications")
            .select("id,user_id,title,message,priority,created_at,scheduled_at")
            .in("id", ids);
          if (error || !rows) {
            return new Response(JSON.stringify({ error: "Lookup failed" }), { status: 500, headers: cors });
          }
          const fresh = rows.filter((r: any) => {
            const age = Date.now() - new Date(r.created_at).getTime();
            const notScheduled = !r.scheduled_at || new Date(r.scheduled_at).getTime() <= Date.now();
            return age <= 5 * 60_000 && notScheduled;
          });
          if (fresh.length === 0) {
            return new Response(JSON.stringify({ sent: 0 }), { status: 200, headers: cors });
          }

          const saJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
          if (!saJson) {
            return new Response(JSON.stringify({ skipped: true }), { status: 200, headers: cors });
          }
          const sa = JSON.parse(saJson) as { client_email: string; private_key: string; project_id: string };

          const userIds = Array.from(new Set(fresh.map((r: any) => r.user_id)));
          const { data: tokens } = await supabaseAdmin
            .from("notification_tokens")
            .select("token,user_id")
            .in("user_id", userIds);
          const byUser = new Map<string, string[]>();
          for (const t of (tokens || []) as any[]) {
            if (!t?.token) continue;
            const arr = byUser.get(t.user_id) || [];
            arr.push(t.token);
            byUser.set(t.user_id, arr);
          }
          if (byUser.size === 0) {
            return new Response(JSON.stringify({ sent: 0 }), { status: 200, headers: cors });
          }

          const accessToken = await mintAccessToken(sa);
          const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
          const invalid: string[] = [];
          let sent = 0;

          await Promise.all(fresh.map(async (n: any) => {
            const list = byUser.get(n.user_id) || [];
            if (list.length === 0) return;
            const title = n.title || "New Notification";
            const bodyText = n.message || "";
            const url = `/salesman/notifications`;
            const tag = `sm-notif-${n.id}`;
            await Promise.all(list.map(async (token) => {
              const message = {
                message: {
                  token,
                  notification: { title, body: bodyText },
                  data: {
                    title, body: bodyText, url, notificationId: String(n.id), tag,
                    icon: "/favicon.ico", badge: "/favicon.ico",
                    priority: n.priority === "critical" ? "high" : "normal",
                    sound: "default",
                  },
                  webpush: {
                    headers: { Urgency: n.priority === "critical" ? "high" : "normal", TTL: "600" },
                    notification: {
                      title, body: bodyText, icon: "/favicon.ico", badge: "/favicon.ico",
                      tag, renotify: true, requireInteraction: n.priority === "critical",
                      vibrate: [200, 100, 200],
                      data: { url, notificationId: String(n.id), tag },
                    },
                    fcm_options: { link: url },
                  },
                  android: { priority: "HIGH" as const, notification: { sound: "default" } },
                },
              };
              try {
                const r = await fetch(endpoint, {
                  method: "POST",
                  headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
                  body: JSON.stringify(message),
                });
                if (r.ok) sent++;
                else {
                  const txt = await r.text().catch(() => "");
                  if (r.status === 404 || r.status === 400 ||
                      /UNREGISTERED|INVALID_ARGUMENT|NOT_FOUND/i.test(txt)) {
                    invalid.push(token);
                  }
                }
              } catch { /* ignore */ }
            }));
          }));

          // Mark delivered_at now — best-effort
          await supabaseAdmin
            .from("salesman_notifications")
            .update({ delivered_at: new Date().toISOString() })
            .in("id", fresh.map((r: any) => r.id))
            .is("delivered_at", null);

          if (invalid.length > 0) {
            await supabaseAdmin.from("notification_tokens").delete().in("token", invalid);
          }

          return new Response(JSON.stringify({ sent, pruned: invalid.length }), { status: 200, headers: cors });
        } catch (e: any) {
          console.error("[sm-push] failed:", e?.message || e);
          return new Response(JSON.stringify({ error: "send failed" }), { status: 500, headers: cors });
        }
      },
    },
  },
});

async function mintAccessToken(sa: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now, exp: now + 3600,
  };
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const signingInput = `${enc(header)}.${enc(claim)}`;
  const key = await importPkcs8(sa.private_key);
  const sig = await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, key,
    new TextEncoder().encode(signingInput));
  const jwt = `${signingInput}.${b64url(new Uint8Array(sig))}`;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!r.ok) throw new Error(`OAuth token mint failed ${r.status}`);
  const j = (await r.json()) as { access_token: string };
  return j.access_token;
}

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function importPkcs8(pem: string): Promise<CryptoKey> {
  const clean = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\\n/g, "\n")
    .replace(/\s+/g, "");
  const bin = atob(clean);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return crypto.subtle.importKey("pkcs8", buf,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}
