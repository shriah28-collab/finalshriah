// Multi Scan session for Price Compare: pure state (no camera, no network), so it is easy to test.
// A held barcode is counted once per cooldown; a scanned barcode that is not in the database is kept
// as "Not found" (nothing is created automatically).
import type { PCProduct } from "./queries";

export const SCAN_COOLDOWN_MS = 3000;

export type ScanItem = { code: string; product: PCProduct | null; qty: number };
export type ScanState = { items: ScanItem[]; history: string[]; lastSeen: Record<string, number> };
export type ScanOutcome = "matched" | "not_found" | "again" | "cooldown";

export const EMPTY_SCAN: ScanState = { items: [], history: [], lastSeen: {} };

export function scanCode(s: ScanState, code: string, product: PCProduct | null, now: number): { state: ScanState; outcome: ScanOutcome } {
  const last = s.lastSeen[code];
  if (last !== undefined && now - last < SCAN_COOLDOWN_MS) return { state: s, outcome: "cooldown" };
  const lastSeen = { ...s.lastSeen, [code]: now };
  const existing = s.items.find((i) => i.code === code);
  if (existing) {
    const items = s.items.map((i) => (i.code === code ? { ...i, qty: i.qty + 1 } : i));
    return { state: { ...s, items, history: [...s.history, code], lastSeen }, outcome: "again" };
  }
  const items = [...s.items, { code, product, qty: 1 }];
  return { state: { ...s, items, history: [...s.history, code], lastSeen }, outcome: product ? "matched" : "not_found" };
}

export function changeQty(s: ScanState, code: string, delta: number): ScanState {
  const items = s.items
    .map((i) => (i.code === code ? { ...i, qty: Math.max(1, i.qty + delta) } : i));
  return { ...s, items };
}

export function removeCode(s: ScanState, code: string): ScanState {
  return { ...s, items: s.items.filter((i) => i.code !== code), history: s.history.filter((c) => c !== code) };
}

/** Undo the last scan: one unit back, or the item itself when it was the only one. */
export function undoLast(s: ScanState): ScanState {
  const code = s.history[s.history.length - 1];
  if (!code) return s;
  const history = s.history.slice(0, -1);
  const item = s.items.find((i) => i.code === code);
  if (!item) return { ...s, history };
  if (item.qty > 1) return { ...s, history, items: s.items.map((i) => (i.code === code ? { ...i, qty: i.qty - 1 } : i)) };
  return { ...s, history, items: s.items.filter((i) => i.code !== code) };
}

export function scanCounts(s: ScanState) {
  const scanned = s.items.reduce((a, i) => a + i.qty, 0);
  const matched = s.items.filter((i) => i.product).length;
  const notFound = s.items.filter((i) => !i.product).length;
  return { scanned, matched, notFound };
}
