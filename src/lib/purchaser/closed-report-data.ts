import type { Closing, Ledger, Purchase } from "@/lib/purchaser/ledger-api";

export type Period = "daily" | "weekly" | "monthly" | "custom";
export const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const fmtDate = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
export function periodRange(p: Period, anchor: string, cf: string, ct: string) {
  if (p === "daily") return { from: anchor, to: anchor, label: fmtDate(anchor) };
  if (p === "weekly") { const dow = new Date(anchor + "T00:00:00Z").getUTCDay(); const s = addDays(anchor, -((dow + 1) % 7)); const e = addDays(s, 6); return { from: s, to: e, label: `${fmtDate(s)} – ${fmtDate(e)}` }; }
  if (p === "monthly") { const s = anchor.slice(0, 7) + "-01"; const n = new Date(s + "T00:00:00Z"); n.setUTCMonth(n.getUTCMonth() + 1); const e = addDays(n.toISOString().slice(0, 10), -1);
    return { from: s, to: e, label: new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(s + "T00:00:00Z")) }; }
  const a = cf <= ct ? cf : ct, b = cf <= ct ? ct : cf; return { from: a, to: b, label: `${fmtDate(a)} – ${fmtDate(b)}` };
}

/** Keep the currently committed closing version, never a reopened historical snapshot. */
export function completedLedgers(ledgers: Ledger[], closings: Pick<Closing, "ledger_id" | "version">[]) {
  const versions = new Set(closings.map((c) => `${c.ledger_id}:${c.version}`));
  return ledgers.filter((l) => l.status === "locked" && versions.has(`${l.id}:${l.lock_count}`));
}
export function eligiblePurchases(ledgers: Ledger[], purchases: Purchase[]) {
  const ids = new Set(ledgers.map((l) => l.id));
  const unique = new Map<string, Purchase>();
  for (const p of purchases) if (ids.has(p.ledger_id) && p.status === "valid" && p.verification_status === "verified") unique.set(p.id, p);
  return [...unique.values()];
}

/** A conservative page size works even when the Data API limits responses to 1,000 rows. */
export async function allReportRows<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await query(start, start + 499);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 500) return rows;
  }
}