import { Capacitor, registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation";
import { supabase } from "@/integrations/supabase/client";

type Fix = { lat: number; lng: number; acc: number | null; speed: number | null; heading: number | null; t: string };

const QUEUE_KEY = "erp:loc-queue";
const MIN_METERS = 25;
const MIN_MS = 20_000;
const FLUSH_MS = 30_000;

let stop: (() => void) | null = null;

function load(): Fix[] { try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); } catch { return []; } }
function save(q: Fix[]) { try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-2000))); } catch { /* ignore */ } }

function dist(a: Fix, b: Fix) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Sends queued fixes. Returns false when tracking was switched off by an admin. */
// One send at a time: the timer and the "back online" event must not post the same points twice.
let sending: Promise<boolean> | null = null;
export function flushLocations(): Promise<boolean> {
  sending ??= sendQueued().finally(() => { sending = null; });
  return sending;
}

async function sendQueued(): Promise<boolean> {
  const q = load();
  if (!q.length || (typeof navigator !== "undefined" && !navigator.onLine)) return true;
  const batch = q.slice(0, 200);
  const { data, error } = await (supabase as any).rpc("emp_push_locations", { _points: batch });
  if (error) return true; // keep queued, retry later
  save(load().slice(batch.length));
  return data !== -1;
}

export function startTracking(): void {
  if (stop) return;
  let last: Fix | null = null;
  let lastAt = 0;
  const onFix = (f: Fix) => {
    const now = Date.now();
    if (last && dist(last, f) < MIN_METERS && now - lastAt < MIN_MS * 3) return;
    if (last && now - lastAt < MIN_MS) return;
    last = f; lastAt = now;
    const q = load(); q.push(f); save(q);
  };
  const timer = setInterval(() => { void flushLocations().then((ok) => { if (!ok) { stopTracking(); save([]); } }); }, FLUSH_MS);
  const online = () => { void flushLocations(); };
  window.addEventListener("online", online);
  let cleanup: () => void;

  if (Capacitor.isNativePlatform()) {
    const BG = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");
    let id: string | undefined; let cancelled = false;
    void BG.addWatcher(
      { backgroundTitle: "ShRiAh ERP", backgroundMessage: "Location tracking is active", requestPermissions: true, stale: false, distanceFilter: 15 },
      (loc, err) => {
        if (err || !loc) return;
        onFix({ lat: loc.latitude, lng: loc.longitude, acc: loc.accuracy ?? null, speed: loc.speed ?? null, heading: loc.bearing ?? null, t: new Date(loc.time ?? Date.now()).toISOString() });
      },
    ).then((wid) => { if (cancelled) void BG.removeWatcher({ id: wid }); else id = wid; });
    cleanup = () => { cancelled = true; if (id) void BG.removeWatcher({ id }); };
  } else if ("geolocation" in navigator) {
    const wid = navigator.geolocation.watchPosition(
      (p) => onFix({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy ?? null, speed: p.coords.speed ?? null, heading: p.coords.heading ?? null, t: new Date(p.timestamp).toISOString() }),
      () => {}, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
    cleanup = () => navigator.geolocation.clearWatch(wid);
  } else cleanup = () => {};

  stop = () => { cleanup(); clearInterval(timer); window.removeEventListener("online", online); };
}

export function stopTracking(): void { stop?.(); stop = null; }
