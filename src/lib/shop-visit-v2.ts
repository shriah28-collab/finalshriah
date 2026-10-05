// Shop Visit V2 — self-contained helpers. Not shared with the legacy Shop Visit module.
import { supabase } from "@/integrations/supabase/client";

export const SV2_BUCKET = "shop-visits-v2";
export const SV2_TABLE = "shop_visit_v2_records";

export type SV2PaymentType = "cash" | "bank" | "credit" | "partial" | "no_sale";

export const SV2_PAY_LABEL: Record<SV2PaymentType, string> = {
  cash: "Cash",
  bank: "Bank",
  credit: "Credit",
  partial: "Partial",
  no_sale: "No Sale",
};

export const SV2_PAY_CLASS: Record<SV2PaymentType, string> = {
  cash: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  bank: "border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400",
  credit: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  partial: "border-violet-500/40 bg-violet-500/10 text-violet-600 dark:text-violet-400",
  no_sale: "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400",
};

export type SV2Record = {
  id: string;
  salesman_id: string;
  customer_id: string | null;
  customer_name: string;
  shop_name: string | null;
  sale_amount: number;
  payment_type: SV2PaymentType;
  cash_amount: number;
  bank_amount: number;
  credit_amount: number;
  is_zero_sale: boolean;
  photo_url: string;
  lat: number | null;
  lng: number | null;
  gps_accuracy: number | null;
  captured_address: string | null;
  location_status: string;
  photo_captured_at: string;
  submitted_at: string;
  device_time: string | null;
  notes: string | null;
  created_at: string;
};

export type SV2LocStatus =
  | "idle"
  | "capturing"
  | "captured"
  | "low_accuracy"
  | "permission"
  | "failed";

export const SV2_LOC_LABEL: Record<SV2LocStatus, string> = {
  idle: "Location not captured",
  capturing: "Capturing location…",
  captured: "Location Captured",
  low_accuracy: "Low GPS Accuracy",
  permission: "Location Permission Required",
  failed: "Unable to Capture Location",
};

export type SV2Fix = {
  lat: number;
  lng: number;
  accuracy: number | null;
  status: SV2LocStatus;
  address: string | null;
};

export async function sv2GetFix(): Promise<{ lat: number; lng: number; accuracy: number | null }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation)
      return reject(Object.assign(new Error("Unable to Capture Location"), { code: 2 }));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? null }),
      (e) => reject(Object.assign(new Error(e.message || "Unable to Capture Location"), { code: e.code })),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  });
}

export async function sv2ReverseGeocode(lat: number, lng: number): Promise<string | null> {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18`,
      { headers: { Accept: "application/json" } },
    );
    if (!r.ok) return null;
    const j: any = await r.json();
    return j?.display_name ?? null;
  } catch {
    return null;
  }
}

export async function sv2UploadPhoto(userId: string, blob: Blob): Promise<string> {
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from(SV2_BUCKET).upload(path, blob, {
    contentType: "image/jpeg",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function sv2PhotoUrl(path: string, expiresIn = 60 * 60 * 12): Promise<string | null> {
  const { data } = await supabase.storage.from(SV2_BUCKET).createSignedUrl(path, expiresIn);
  return data?.signedUrl ?? null;
}

/** Signed URLs for many paths at once (keyed by path). */
export async function sv2PhotoUrls(paths: string[], expiresIn = 60 * 60 * 12) {
  const uniq = Array.from(new Set(paths.filter(Boolean)));
  const map: Record<string, string> = {};
  if (!uniq.length) return map;
  const { data } = await supabase.storage.from(SV2_BUCKET).createSignedUrls(uniq, expiresIn);
  (data ?? []).forEach((d: any) => {
    if (d?.path && d?.signedUrl) map[d.path] = d.signedUrl;
  });
  return map;
}

export function sv2DayBounds(day: string) {
  const start = new Date(`${day}T00:00:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { fromISO: start.toISOString(), toISO: end.toISOString() };
}

export function sv2FmtGap(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 1) return "less than a minute";
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"}`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

/**
 * Sort ascending by photo_captured_at and compute approximate time from the
 * previous shop = current photo_captured_at − previous submitted_at
 * (fallback: previous photo_captured_at). Timestamps only — no live tracking.
 */
export function sv2WithGaps<T extends SV2Record>(rows: T[]): (T & { seq: number; gapLabel: string })[] {
  const sorted = [...rows].sort(
    (a, b) => new Date(a.photo_captured_at).getTime() - new Date(b.photo_captured_at).getTime(),
  );
  return sorted.map((r, i) => {
    if (i === 0) return { ...r, seq: 1, gapLabel: "First Visit" };
    const prev = sorted[i - 1];
    const prevTime = prev.submitted_at
      ? new Date(prev.submitted_at).getTime()
      : new Date(prev.photo_captured_at).getTime();
    const diff = new Date(r.photo_captured_at).getTime() - prevTime;
    return { ...r, seq: i + 1, gapLabel: diff > 0 ? sv2FmtGap(diff) : "less than a minute" };
  });
}

export function sv2Summary(rows: SV2Record[]) {
  const withGaps = sv2WithGaps(rows);
  const total = withGaps.length;
  const unique = new Set(withGaps.map((r) => r.customer_id ?? r.customer_name)).size;
  const amount = withGaps.reduce((s, r) => s + Number(r.sale_amount ?? 0), 0);
  const first = withGaps[0]?.photo_captured_at ?? null;
  const last = withGaps[total - 1]?.photo_captured_at ?? null;
  let avgGap: string = "—";
  if (total > 1) {
    let sum = 0;
    for (let i = 1; i < withGaps.length; i++) {
      const prev = withGaps[i - 1];
      const prevTime = new Date(prev.submitted_at ?? prev.photo_captured_at).getTime();
      sum += Math.max(0, new Date(withGaps[i].photo_captured_at).getTime() - prevTime);
    }
    avgGap = sv2FmtGap(sum / (total - 1));
  }
  const n = (v: any) => Number(v ?? 0);
  const cash = withGaps.reduce((s, r) => s + n(r.cash_amount), 0);
  const bank = withGaps.reduce((s, r) => s + n(r.bank_amount), 0);
  const credit = withGaps.reduce((s, r) => s + n(r.credit_amount), 0);
  const partialAmount = withGaps.filter((r) => r.payment_type === "partial").reduce((s, r) => s + n(r.sale_amount), 0);
  const countBy = (t: SV2PaymentType) => withGaps.filter((r) => r.payment_type === t).length;
  const zeroSales = withGaps.filter((r) => r.is_zero_sale || n(r.sale_amount) === 0).length;
  return {
    rows: withGaps, total, unique, amount, first, last, avgGap,
    cash, bank, credit, partialAmount, zeroSales,
    cashCount: countBy("cash"), bankCount: countBy("bank"),
    creditCount: countBy("credit"), partialCount: countBy("partial"), noSaleCount: countBy("no_sale"),
  };
}

export function sv2Time(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function sv2MapsUrl(lat: number | null, lng: number | null) {
  if (lat == null || lng == null) return null;
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

export function sv2LoadLeaflet(): Promise<any> {
  return new Promise((resolve, reject) => {
    if ((window as any).L) return resolve((window as any).L);
    if (!document.querySelector('link[data-leaflet="1"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      link.setAttribute("data-leaflet", "1");
      document.head.appendChild(link);
    }
    const s = document.createElement("script");
    s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    s.async = true;
    s.onload = () => resolve((window as any).L);
    s.onerror = () => reject(new Error("Map failed to load"));
    document.head.appendChild(s);
  });
}
