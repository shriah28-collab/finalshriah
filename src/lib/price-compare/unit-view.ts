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
/** The Carton / Piece tab was removed (17 Dec): prices are always ranked and shown per carton, with the piece price beside. */
export function useUnitView(): PUnit {
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => cur, () => "ctn");
  return "ctn";
}
