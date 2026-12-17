import { useSyncExternalStore } from "react";
import type { PUnit } from "./queries";

/** Carton / Piece switch of the Price Compare page — one choice for list and details, kept on this device. */
const KEY = "pc-unit-view";
const subs = new Set<() => void>();
function read(): PUnit {
  try { return localStorage.getItem(KEY) === "pc" ? "pc" : "ctn"; } catch { return "ctn"; }
}
let cur: PUnit = typeof window === "undefined" ? "ctn" : read();
export function setUnitView(u: PUnit) {
  cur = u;
  try { localStorage.setItem(KEY, u); } catch { /* private mode */ }
  subs.forEach((f) => f());
}
export function useUnitView(): PUnit {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => cur, () => "ctn");
}
