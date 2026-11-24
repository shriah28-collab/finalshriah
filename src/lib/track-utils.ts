export type Pt = { lat: number; lng: number; recorded_at: string; speed?: number | null };
export type Stop = { lat: number; lng: number; start: string; end: string; seconds: number; from: number; to: number };
export type Report = { distanceKm: number; maxKmh: number; avgKmh: number; movingSec: number; stoppedSec: number; points: number; stops: Stop[] };

export const STOP_RADIUS_M = 50;
export const STOP_MIN_SEC = 60;

export function meters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const ts = (p: Pt) => new Date(p.recorded_at).getTime();

/** Segment speed in km/h: the device's own speed when sane, otherwise distance / time. */
export function pointKmh(pts: Pt[], i: number): number | null {
  const p = pts[i];
  if (p.speed != null && p.speed >= 0 && p.speed < 56) return p.speed * 3.6;
  if (i === 0) return null;
  const dt = (ts(p) - ts(pts[i - 1])) / 1000;
  if (dt < 2) return null;
  return (meters(pts[i - 1], p) / dt) * 3.6;
}

export function findStops(pts: Pt[]): Stop[] {
  const out: Stop[] = [];
  let i = 0;
  while (i < pts.length) {
    let j = i;
    while (j + 1 < pts.length && meters(pts[i], pts[j + 1]) < STOP_RADIUS_M) j++;
    const sec = (ts(pts[j]) - ts(pts[i])) / 1000;
    if (j > i && sec >= STOP_MIN_SEC) {
      let la = 0, ln = 0;
      for (let k = i; k <= j; k++) { la += pts[k].lat; ln += pts[k].lng; }
      out.push({ lat: la / (j - i + 1), lng: ln / (j - i + 1), start: pts[i].recorded_at, end: pts[j].recorded_at, seconds: sec, from: i, to: j });
      i = j + 1;
    } else i++;
  }
  return out;
}

export function analyze(pts: Pt[]): Report {
  const stops = findStops(pts);
  const inStop = new Array(pts.length).fill(-1);
  stops.forEach((s, si) => { for (let k = s.from; k <= s.to; k++) inStop[k] = si; });
  let dist = 0, moving = 0, max = 0;
  for (let i = 1; i < pts.length; i++) {
    if (inStop[i] !== -1 && inStop[i] === inStop[i - 1]) continue;
    const dt = (ts(pts[i]) - ts(pts[i - 1])) / 1000;
    if (dt <= 0 || dt > 600) continue;
    const d = meters(pts[i - 1], pts[i]);
    if ((d / dt) * 3.6 > 200) continue;
    dist += d; moving += dt;
    const v = pointKmh(pts, i);
    if (v != null && v <= 200 && v > max) max = v;
  }
  const stopped = stops.reduce((a, s) => a + s.seconds, 0);
  return { distanceKm: dist / 1000, maxKmh: max, avgKmh: moving > 0 ? (dist / moving) * 3.6 : 0, movingSec: moving, stoppedSec: stopped, points: pts.length, stops };
}

export function fmtDur(sec: number) {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}
export function fmtTime(t: string) {
  return new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });
}
