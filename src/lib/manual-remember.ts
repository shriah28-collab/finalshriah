// Fixed details of a manual pay slip employee: typed once, reused from the saved lists.
export const FIXED_KEYS = ["salary", "iqama", "phone"] as const;
type Fixed = { name: string; shopId: string; salary: string; iqama: string; phone: string };

const key = (name: string) => (name || "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Returns the row with its empty fixed fields filled from saved lists (the first list wins).
 * Same name AND same shop; with no shop chosen, only if that name belongs to a single shop.
 */
export function fillFixed<T extends Fixed>(row: T, lists: { rows: Partial<Fixed>[] }[]): T {
  const name = key(row.name);
  if (!name) return row;
  let same = lists.flatMap((l) => l.rows || []).filter((r) => key(r.name ?? "") === name);
  if (row.shopId) same = same.filter((r) => r.shopId === row.shopId);
  else if (new Set(same.map((r) => r.shopId).filter(Boolean)).size > 1) return row;
  const add: Partial<Fixed> = {};
  for (const f of FIXED_KEYS) {
    if (row[f].trim()) continue;
    const found = same.find((r) => r[f]?.trim())?.[f];
    if (found) add[f] = found;
  }
  return Object.keys(add).length ? { ...row, ...add } : row;
}
