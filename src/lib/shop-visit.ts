// Shop Visit helpers — GPS, battery, network, upload, distance.
import { supabase } from "@/integrations/supabase/client";

export type FixMeta = {
  lat: number; lng: number;
  accuracy: number | null;
  battery: number | null;
  network: string;
  address: string | null;
  deviceTime: string;
};

export function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export async function readBattery(): Promise<number | null> {
  try {
    const b = await (navigator as any).getBattery?.();
    return b ? Math.round((b.level ?? 0) * 100) : null;
  } catch { return null; }
}

export function readNetwork(): string {
  if (typeof navigator === "undefined") return "unknown";
  if (!navigator.onLine) return "offline";
  const c = (navigator as any).connection;
  return c?.effectiveType ? String(c.effectiveType) : "online";
}

export async function getCurrentFix(): Promise<{ lat: number; lng: number; accuracy: number | null }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation)
      return reject(new Error("Geolocation unavailable"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? null }),
      (e) => reject(new Error(e.message || "Failed to get GPS")),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  });
}

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18`,
      { headers: { Accept: "application/json" } },
    );
    if (!r.ok) return null;
    const j: any = await r.json();
    return j?.display_name ?? null;
  } catch { return null; }
}

/** Upload a JPEG blob to shop-visits bucket under {userId}/{ts}.jpg */
export async function uploadVisitPhoto(userId: string, blob: Blob): Promise<string> {
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from("shop-visits").upload(path, blob, {
    contentType: "image/jpeg",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  return path;
}

/** Signed URL for private shop-visits photos. */
export async function getVisitPhotoUrl(path: string, expiresIn = 60 * 60 * 24): Promise<string> {
  const { data, error } = await supabase.storage.from("shop-visits").createSignedUrl(path, expiresIn);
  if (error) throw error;
  return data.signedUrl;
}
