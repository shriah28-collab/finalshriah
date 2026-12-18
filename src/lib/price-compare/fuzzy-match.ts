import type { PCMatchRule } from "./queries";

/** Prepared owner rules: synonym map, words to ignore, words that must match. */
export type MatchRules = { syn: Map<string, string>; ignore: Set<string>; must: Set<string> };
export function prepareRules(list: PCMatchRule[]): MatchRules {
  const syn = new Map<string, string>(), ignore = new Set<string>(), must = new Set<string>();
  for (const r of list) {
    const ws = r.words.map((w) => w.toUpperCase().replace(/[^A-Z0-9\u0600-\u06FF]/g, "")).filter(Boolean);
    if (r.kind === "same") ws.forEach((w) => syn.set(w, ws[0]));
    else if (r.kind === "ignore") ws.forEach((w) => ignore.add(w));
    else ws.forEach((w) => must.add(w));
  }
  return { syn, ignore, must };
}

/** Size / pack numbers such as 245ML, 1.5KG, 2.6OZ, *30, 6X, (28+1)*4 — these must always be equal. */
function sizes(name: string): string[] {
  const u = name.toUpperCase().replace(/,/g, ".");
  const out: string[] = [];
  for (const m of u.matchAll(/(\d+(?:\.\d+)?)\s*(ML|LTR|LR|LT|L|KG|GM|GR|G|OZ|LB|PCS|PC|CM|MM)\b/g)) {
    let n = parseFloat(m[1]); let unit = m[2];
    if (unit === "LTR" || unit === "LR" || unit === "LT") unit = "L";
    if (unit === "GM" || unit === "GR") unit = "G";
    if (unit === "L") { n *= 1000; unit = "ML"; }
    if (unit === "KG") { n *= 1000; unit = "G"; }
    out.push(`${+n.toFixed(2)}${unit}`);
  }
  for (const m of u.matchAll(/[*X×]\s*(\d+)|(\d+)\s*[X×*]/g)) out.push(`#${m[1] ?? m[2]}`);
  return [...new Set(out)].sort();
}

function words(name: string, r: MatchRules): string[] {
  return name.toUpperCase()
    .replace(/\d+(?:[.,]\d+)?\s*(ML|LTR|LR|LT|L|KG|GM|GR|G|OZ|LB|PCS|PC|CM|MM)\b/g, " ")
    .split(/[^A-Z\u0600-\u06FF]+/).filter((w) => w.length >= 2)
    .filter((w) => !r.ignore.has(w))
    .map((w) => r.syn.get(w) ?? w);
}

/** Edit distance ≤ 1 for short words, ≤ 2 for long ones (COCOLATE ≈ CHOCOLATE). */
export function close(a: string, b: string): boolean {
  if (a === b) return true;
  const lim = Math.max(a.length, b.length) >= 7 ? 2 : 1;
  if (Math.abs(a.length - b.length) > lim) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] <= lim;
}

/** 0…1 similarity, or 0 when sizes/packs differ or a "must" word is on one side only. */
export function nameScore(a: string, b: string, r: MatchRules): number {
  const sa = sizes(a), sb = sizes(b);
  if ((sa.length || sb.length) && sa.join("|") !== sb.join("|")) return 0;
  const wa = words(a, r), wb = words(b, r);
  if (!wa.length || !wb.length) return 0;
  for (const m of r.must) if (wa.includes(m) !== wb.includes(m)) return 0;
  const used = new Set<number>();
  let hit = 0;
  for (const w of wa) {
    const j = wb.findIndex((x, k) => !used.has(k) && close(w, x));
    if (j >= 0) { used.add(j); hit++; }
  }
  return (2 * hit) / (wa.length + wb.length);
}

/** Best existing product that looks like this invoice line (only a suggestion — the owner links it). */
export function bestLookalike<T extends { id: string; name: string }>(name: string, list: T[], r: MatchRules, min = 0.7): { p: T; score: number } | null {
  let best: { p: T; score: number } | null = null;
  for (const p of list) {
    const s = nameScore(name, p.name, r);
    if (s >= min && (!best || s > best.score)) best = { p, score: s };
  }
  return best;
}
