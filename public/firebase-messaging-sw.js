/* Firebase Cloud Messaging service worker — handles true BACKGROUND pushes.
 * This file is intentionally in /public so it is served from the site root. */
/* eslint-disable no-undef */

const RECENT_TAG_TTL_MS = 15_000;
const recentTags = new Map();

function cleanupRecentTags() {
  const now = Date.now();
  for (const [tag, ts] of recentTags.entries()) {
    if (now - ts > RECENT_TAG_TTL_MS) recentTags.delete(tag);
  }
}

function normalizePayload(payload) {
  const notification = payload?.notification || payload?.webpush?.notification || {};
  const data = payload?.data || notification?.data || {};
  const title = notification.title || data.title || "Notification";
  const body = notification.body || data.body || "";
  const tag = data.tag || notification.tag || (data.orderId ? `order-${data.orderId}` : `fcm-${Date.now()}`);
  const url = data.url || payload?.fcmOptions?.link || payload?.fcm_options?.link || "/";

  return {
    title,
    options: {
      body,
      icon: notification.icon || data.icon || "/favicon.ico",
      badge: notification.badge || data.badge || "/favicon.ico",
      tag,
      renotify: true,
      requireInteraction: false,
      vibrate: [200, 100, 200],
      data: { ...data, url, tag },
    },
  };
}

async function hasFocusedClient() {
  const all = await clients.matchAll({ type: "window", includeUncontrolled: true });
  return all.some((client) => client.focused || client.visibilityState === "visible");
}

async function showPushNotification(payload) {
  cleanupRecentTags();
  const { title, options } = normalizePayload(payload);
  console.log("[FCM SW] background notification received:", {
    tag: options.tag,
    orderId: options.data?.orderId,
    title,
  });

  // DEBUG: temporarily disabled hasFocusedClient() suppression so all
  // push notifications show even when the app is focused.
  // if (await hasFocusedClient()) {
  //   console.log("[FCM SW] skipped system notification because app is foreground:", options.tag);
  //   return;
  // }

  if (recentTags.has(options.tag)) {
    console.log("[FCM SW] duplicate notification skipped:", options.tag);
    return;
  }
  recentTags.set(options.tag, Date.now());
  await self.registration.showNotification(title, options);
  console.log("[FCM SW] showNotification displayed:", options.tag);
}

// Activate immediately on install/update so a fresh SW serves pushes right away.
self.addEventListener("install", (event) => {
  console.log("[FCM SW] installing");
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  console.log("[FCM SW] service worker active");
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { data: { title: "Notification", body: event.data?.text?.() || "" } };
  }
  event.waitUntil(showPushNotification(payload));
});

// Click → focus existing tab on the target URL, or open a new one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  // Only pages of this app may be opened from a notification.
  let target = data.url || (data.orderId ? "/store-admin" : "/");
  try {
    const t = new URL(target, self.location.origin);
    target = t.origin === self.location.origin ? t.pathname + t.search : "/";
  } catch { target = "/"; }
  console.log("[FCM SW] notification click:", { target, orderId: data.orderId, tag: event.notification.tag });
  event.waitUntil((async () => {
    const all = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      try {
        const u = new URL(c.url);
        if (u.pathname.startsWith(target.split("?")[0])) {
          await c.focus();
          return;
        }
      } catch { /* noop */ }
    }
    // Try to focus any open window first, then navigate it.
    if (all[0] && "navigate" in all[0]) {
      try { await all[0].focus(); await all[0].navigate(target); return; } catch { /* noop */ }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});

/* ------------------------------------------------------------------------------------------
 * App shell cache (offline start). Online users always get the live page (network first);
 * the last good copy of each visited page is kept so the app can still open without internet.
 * Only same-origin GET page loads and hashed /assets files are touched. API calls, server
 * functions and Supabase requests are never cached here.
 * ------------------------------------------------------------------------------------------ */
const SHELL_CACHE = "shriah-shell-v1";

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith("shriah-shell-") && n !== SHELL_CACHE).map((n) => caches.delete(n)));
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_serverFn") || url.pathname.startsWith("/~oauth")) return;

  // Hashed build files never change: serve from cache, fill it on first use.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    })());
    return;
  }

  // Public customer pages are never touched: a failed load must not send customers into the staff app / login page.
  if (req.mode === "navigate" && /^\/(store|login|privacy|terms|reset-password|offline|no-access)(\/|$)/.test(url.pathname)) return;

  // Page loads: live first, last good copy when there is no connection.
  if (req.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const res = await fetch(req);
        const type = res.headers.get("content-type") || "";
        if (res.ok && !res.redirected && type.includes("text/html")) {
          cache.put(url.pathname + url.search, res.clone()).catch(() => {});
          cache.put("/__last", new Response(url.pathname + url.search)).catch(() => {});
        }
        return res;
      } catch (err) {
        const hit = await cache.match(url.pathname + url.search);
        if (hit) return hit;
        const last = await cache.match("/__last");
        const lastUrl = last ? await last.text() : "";
        if (lastUrl && lastUrl.startsWith("/") && !lastUrl.startsWith("//") && lastUrl !== url.pathname + url.search) {
          return new Response(
            "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>ShRiAh ERP</title><script>location.replace(" + JSON.stringify(lastUrl) + ")</script>",
            { headers: { "content-type": "text/html; charset=utf-8" } },
          );
        }
        throw err;
      }
    })());
  }
});

// The app asks (when online) for every page's code to be stored, so all pages open without internet.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "precache") event.waitUntil(precacheAssets());
});

async function precacheAssets() {
  try {
    const res = await fetch("/asset-manifest.json", { cache: "no-store" });
    if (!res.ok) return;
    const { files } = await res.json();
    if (!Array.isArray(files)) return;
    const cache = await caches.open(SHELL_CACHE);
    // Drop files of older builds so the stored copy does not keep growing.
    const keep = new Set(files);
    for (const k of await cache.keys()) {
      const p = new URL(k.url).pathname;
      if (p.startsWith("/assets/") && !keep.has(p)) await cache.delete(k);
    }
    const missing = [];
    for (const f of files) if (!(await cache.match(f))) missing.push(f);
    for (let i = 0; i < missing.length; i += 2) {
      await Promise.all(missing.slice(i, i + 2).map(async (f) => {
        try { const r = await fetch(f); if (r.ok) await cache.put(f, r); } catch (e) { /* retried next start */ }
      }));
    }
  } catch (e) { /* offline or no manifest: nothing to do */ }
}
