// Location tracker for the salesman module.
//
// Runtime strategy:
// - Native Android (Capacitor APK): uses @capacitor-community/background-geolocation
//   which runs an Android Foreground Location Service. GPS keeps flowing when the
//   app is minimized, the screen is locked, or another app is on top. A persistent
//   "Location tracking is active" notification is shown, as Android requires.
// - Web / PWA: falls back to the Web Geolocation API (watchPosition + heartbeat).
//   Browsers cannot track in the background — the APK is required for that.
//
// Offline resilience:
// - Every fix is queued in localStorage and flushed to Supabase.
// - If the network is down, pings pile up in the queue and are drained as soon
//   as connectivity or a new fix returns.

import { supabase } from "@/integrations/supabase/client";

export type PermissionState = "granted" | "denied" | "prompt" | "unknown";

type Fix = {
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  battery: number | null;
  captured_at: string;
  source: string;
};

const MIN_MOVEMENT_METERS = 25;      // native emits often — dedupe by distance
const HEARTBEAT_MS = 20_000;          // 20s cadence when idle
const QUEUE_KEY = "salesman.location.queue.v1";
const AUTOSTART_KEY = "salesman.location.autostart.v1"; // { userId } when active

let webWatchId: number | null = null;
let nativeWatcherId: string | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let lastLat: number | null = null;
let lastLng: number | null = null;
let lastSyncAt = 0;
let currentUserId: string | null = null;

// ---------- utils ----------

function isNativeCapacitor(): boolean {
  try {
    const cap = (globalThis as any).Capacitor;
    return !!cap?.isNativePlatform?.();
  } catch { return false; }
}

function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

async function readBattery(): Promise<number | null> {
  try {
    const bat = await (navigator as any).getBattery?.();
    if (!bat) return null;
    return Math.round((bat.level ?? 0) * 100);
  } catch { return null; }
}

// ---------- offline queue ----------

function loadQueue(): Fix[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as Fix[]) : [];
  } catch { return []; }
}

function saveQueue(q: Fix[]) {
  try {
    if (typeof localStorage === "undefined") return;
    // Cap queue at 500 to protect storage.
    const capped = q.length > 500 ? q.slice(-500) : q;
    localStorage.setItem(QUEUE_KEY, JSON.stringify(capped));
  } catch { /* noop */ }
}

function enqueue(fix: Fix) {
  const q = loadQueue();
  q.push(fix);
  saveQueue(q);
}

async function flushQueue(userId: string) {
  const q = loadQueue();
  if (q.length === 0) return;
  const rows = q.map((f) => ({ user_id: userId, ...f }));
  const { error } = await supabase.from("salesman_locations").insert(rows as any);
  if (error) {
    // Leave the queue in place; try again on next tick.
    console.warn("[tracker] flush failed", error.message);
    return;
  }
  saveQueue([]);
}

async function upsertStatus(userId: string, patch: Record<string, any>) {
  const { error } = await supabase
    .from("salesman_location_status")
    .upsert({ user_id: userId, ...patch } as any, { onConflict: "user_id" });
  if (error) console.warn("[tracker] status upsert failed", error.message);
}

async function persistFix(userId: string, fix: Fix) {
  // Always enqueue first — so a network drop mid-request still keeps the fix.
  enqueue(fix);
  lastLat = fix.lat;
  lastLng = fix.lng;
  lastSyncAt = Date.now();

  // Best-effort immediate flush + status upsert.
  if (typeof navigator === "undefined" || navigator.onLine !== false) {
    await flushQueue(userId);
    await upsertStatus(userId, {
      lat: fix.lat,
      lng: fix.lng,
      accuracy: fix.accuracy,
      speed: fix.speed,
      heading: fix.heading,
      battery: fix.battery,
      permission_state: "granted",
      tracking_enabled: true,
      last_seen_at: fix.captured_at,
    });
  }
}

// ---------- permissions ----------

export async function queryPermissionState(): Promise<PermissionState> {
  try {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) return "unknown";
    const res = await navigator.permissions.query({ name: "geolocation" as PermissionName });
    return (res.state as PermissionState) ?? "unknown";
  } catch { return "unknown"; }
}

export async function ensurePermission(): Promise<PermissionState> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) return "denied";
  const state = await queryPermissionState();
  if (state === "granted" || state === "denied") return state;
  return new Promise<PermissionState>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve("granted"),
      (err) => resolve(err.code === err.PERMISSION_DENIED ? "denied" : "prompt"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  });
}

// ---------- fix handlers ----------

async function onFix(lat: number, lng: number, opts: {
  accuracy?: number | null;
  speed?: number | null;
  heading?: number | null;
  ts?: number;
  source?: string;
  force?: boolean;
} = {}) {
  if (!currentUserId) return;
  if (!opts.force && lastLat != null && lastLng != null) {
    const moved = haversineMeters(lastLat, lastLng, lat, lng);
    const overdue = Date.now() - lastSyncAt >= HEARTBEAT_MS;
    if (moved < MIN_MOVEMENT_METERS && !overdue) return;
  }
  const battery = await readBattery();
  const fix: Fix = {
    lat, lng,
    accuracy: opts.accuracy ?? null,
    speed: opts.speed ?? null,
    heading: opts.heading ?? null,
    battery,
    captured_at: new Date(opts.ts ?? Date.now()).toISOString(),
    source: opts.source ?? (isNativeCapacitor() ? "android-bg" : "web"),
  };
  await persistFix(currentUserId, fix);
}

// ---------- native (Capacitor) ----------

async function loadBgGeo(): Promise<any | null> {
  try {
    // Variable specifier + @vite-ignore keeps Vite/Rollup from trying to resolve
    // this native-only package (it ships no web entry) during the web build.
    const spec = "@capacitor-community/background-geolocation";
    const mod: any = await import(/* @vite-ignore */ spec);
    return mod.BackgroundGeolocation ?? mod.default ?? mod;
  } catch {
    return null;
  }
}

async function startNative(userId: string): Promise<PermissionState> {
  try {
    const BackgroundGeolocation = await loadBgGeo();
    if (!BackgroundGeolocation?.addWatcher) return "unknown";


    // Stop any previous watcher.
    if (nativeWatcherId) {
      try { await BackgroundGeolocation.removeWatcher({ id: nativeWatcherId }); } catch {}
      nativeWatcherId = null;
    }

    nativeWatcherId = await BackgroundGeolocation.addWatcher(
      {
        // Persistent notification — required by Android for background location.
        backgroundTitle: "Location tracking is active",
        backgroundMessage: "Your location is being shared with the ERP admin.",
        requestPermissions: true,
        // Emit a stale fix so tracking resumes instantly on reopen.
        stale: false,
        // Meters between forced updates (we further dedupe in JS).
        distanceFilter: 15,
      },
      (location: any, error: any) => {
        if (error) {
          if (error.code === "NOT_AUTHORIZED") {
            void upsertStatus(userId, { permission_state: "denied", tracking_enabled: false });
          }
          console.warn("[tracker/native] error", error);
          return;
        }
        if (!location) return;
        void onFix(location.latitude, location.longitude, {
          accuracy: location.accuracy ?? null,
          speed: location.speed ?? null,
          heading: location.bearing ?? null,
          ts: location.time ?? Date.now(),
          source: "android-bg",
        });
      },
    );

    await upsertStatus(userId, { permission_state: "granted", tracking_enabled: true });
    return "granted";
  } catch (e) {
    console.warn("[tracker] native start failed, falling back to web", e);
    return startWeb(userId);
  }
}

async function stopNative() {
  if (!nativeWatcherId) return;
  try {
    const BackgroundGeolocation = await loadBgGeo();
    if (BackgroundGeolocation?.removeWatcher) {
      await BackgroundGeolocation.removeWatcher({ id: nativeWatcherId });
    }
  } catch { /* noop */ }

  nativeWatcherId = null;
}

// ---------- web fallback ----------

async function startWeb(userId: string): Promise<PermissionState> {
  const perm = await ensurePermission();
  await upsertStatus(userId, { permission_state: perm, tracking_enabled: perm === "granted" });
  if (perm !== "granted") return perm;
  if (webWatchId != null) return perm;

  try {
    webWatchId = navigator.geolocation.watchPosition(
      (pos) => onFix(pos.coords.latitude, pos.coords.longitude, {
        accuracy: pos.coords.accuracy ?? null,
        speed: pos.coords.speed ?? null,
        heading: pos.coords.heading ?? null,
        ts: pos.timestamp,
        source: "web",
      }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          void upsertStatus(userId, { permission_state: "denied", tracking_enabled: false });
        }
      },
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 30_000 },
    );
  } catch (e) { console.warn("[tracker] watchPosition failed", e); }

  heartbeat = setInterval(() => { void syncNow(); }, HEARTBEAT_MS);
  void syncNow();
  return perm;
}

function stopWeb() {
  if (webWatchId != null && typeof navigator !== "undefined") {
    try { navigator.geolocation.clearWatch(webWatchId); } catch {}
  }
  webWatchId = null;
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
}

// ---------- public API ----------

export async function syncNow(): Promise<boolean> {
  if (!currentUserId) return false;
  // Try to drain the queue regardless of a fresh fix.
  await flushQueue(currentUserId).catch(() => {});
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) return false;
  return new Promise<boolean>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await onFix(pos.coords.latitude, pos.coords.longitude, {
          accuracy: pos.coords.accuracy ?? null,
          speed: pos.coords.speed ?? null,
          heading: pos.coords.heading ?? null,
          ts: pos.timestamp,
          source: "manual",
          force: true,
        });
        resolve(true);
      },
      () => resolve(false),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  });
}

export async function startTracking(userId: string): Promise<PermissionState> {
  if (typeof window === "undefined") return "unknown";
  currentUserId = userId;

  // Remember who was tracking so we can auto-resume after reboot / cold start.
  try { localStorage.setItem(AUTOSTART_KEY, JSON.stringify({ userId })); } catch {}

  // Drain any queued fixes from a prior session.
  void flushQueue(userId);

  // Flush whenever we come back online.
  if (typeof window !== "undefined") {
    window.addEventListener("online", () => { void flushQueue(userId); });
  }

  return isNativeCapacitor() ? startNative(userId) : startWeb(userId);
}

export async function stopTracking() {
  await stopNative();
  stopWeb();
  currentUserId = null;
  lastLat = null;
  lastLng = null;
  lastSyncAt = 0;
  try { localStorage.removeItem(AUTOSTART_KEY); } catch {}
}

/** Called on logout to record a final ping and mark offline. */
export async function flushOnLogout() {
  await syncNow().catch(() => false);
  await stopTracking();
}

/**
 * Auto-resume tracking on app cold-start if the salesman was previously
 * signed in and tracking was active (handles device reboot + relaunch).
 */
export async function resumeTrackingIfNeeded(userId: string): Promise<void> {
  try {
    const raw = localStorage.getItem(AUTOSTART_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { userId?: string };
    if (parsed?.userId && parsed.userId === userId) {
      await startTracking(userId);
    }
  } catch { /* noop */ }
}
