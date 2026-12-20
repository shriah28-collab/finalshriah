// Local draft of the Add / Edit Product form. Lives on this phone / browser only (localStorage),
// so it works offline and survives close, refresh, app restart or a crash. Never sent to the server.
// Keys are per user, so another login on the same phone never sees this draft.

const PREFIX = "pc-draft:v1:";
const MAX_AGE_MS = 7 * 24 * 3600_000;

export type ProductDraft = { savedAt: number; form: unknown; blocks: unknown[] };

export function draftKey(userId: string, productId: string | null) {
  return `${PREFIX}${userId}:${productId ?? "new"}`;
}

export function readDraft(key: string): ProductDraft | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw) as ProductDraft;
    if (!d || typeof d.savedAt !== "number" || Date.now() - d.savedAt > MAX_AGE_MS) { localStorage.removeItem(key); return null; }
    return d;
  } catch { return null; }
}

export function writeDraft(key: string, d: Omit<ProductDraft, "savedAt">): boolean {
  try {
    localStorage.setItem(key, JSON.stringify({ ...d, savedAt: Date.now() }));
    return true;
  } catch { return false; } // storage full or blocked: the form still works, the draft just is not kept
}

export function clearDraft(key: string) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

/** Only typed values count: a draft with no name, barcode, price or company is not worth offering back. */
export function hasContent(d: ProductDraft): boolean {
  const f = (d.form ?? {}) as Record<string, unknown>;
  const blocks = (d.blocks ?? []) as Record<string, unknown>[];
  return !!(String(f.name ?? "").trim() || String(f.barcode ?? "").trim() || String(f.sale_price ?? "").trim()
    || blocks.some((b) => String(b.company_name ?? "").trim() || String(b.purchase_price ?? "").trim()));
}

/** Comparison key that ignores the random row keys, so "nothing changed" is detected correctly. */
export function snapshot(form: unknown, blocks: Record<string, unknown>[]): string {
  return JSON.stringify({ f: form, b: blocks.map(({ key: _k, collapsed: _c, ...rest }) => rest) });
}
