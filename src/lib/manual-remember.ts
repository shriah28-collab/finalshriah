// Fixed details of a manual pay slip employee: typed once, reused every month.
export const FIXED_KEYS = ["salary", "iqama", "phone"] as const;
type Fixed = { id: string; name: string; salary: string; iqama: string; phone: string };

const key = (name: string) => (name || "").trim().toLowerCase().replace(/\s+/g, " ");

/** Fills only the empty fixed fields from saved lists (matched by name; the first list wins). */
export function fillFixed<T extends Fixed>(rows: T[], lists: { rows: Partial<Fixed>[] }[]): T[] {
  const known = new Map<string, Partial<Fixed>>();
  for (const l of lists) for (const r of l.rows || []) {
    const k = key(r.name ?? "");
    if (!k) continue;
    const m = known.get(k) ?? {};
    for (const f of FIXED_KEYS) if (!m[f] && r[f]) m[f] = r[f];
    known.set(k, m);
  }
  let changed = false;
  const out = rows.map((r) => {
    const m = known.get(key(r.name));
    const add: Partial<Fixed> = {};
    for (const f of FIXED_KEYS) if (!r[f] && m?.[f]) add[f] = m[f];
    if (!Object.keys(add).length) return r;
    changed = true;
    return { ...r, ...add };
  });
  return changed ? out : rows;
}

/**
 * Copies fixed fields typed in this session (`typed` = "rowId:field") into a saved list, so an old copy on
 * this device never overwrites newer values. Never adds, removes or blanks a row. Null = nothing to save.
 */
export function mergeFixed<T extends Fixed>(stored: T[], current: T[], typed: ReadonlySet<string>): T[] | null {
  let changed = false;
  const out = stored.map((s) => {
    const r = current.find((x) => x.id === s.id);
    if (!r || key(r.name) !== key(s.name)) return s;
    const add: Partial<Fixed> = {};
    for (const f of FIXED_KEYS) if (typed.has(`${r.id}:${f}`) && r[f] && r[f] !== s[f]) add[f] = r[f];
    if (!Object.keys(add).length) return s;
    changed = true;
    return { ...s, ...add };
  });
  return changed ? out : null;
}
