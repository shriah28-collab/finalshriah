// Forgiving name matching: "roksa" ~ "ruqsa", "raksa" ~ "ruqsa", "azoz" ~ "azzouz".
// Pure, no network.

const MAP: Record<string, string> = { q: "k", c: "k", x: "ks", z: "s", w: "v", y: "i", j: "g", ph: "f" };

/** Sound-alike key: lowercase, drop vowels/duplicates, merge similar consonants. */
export function soundKey(s: string): string {
  let t = s.toLowerCase().replace(/[^a-z0-9ঀ-৿؀-ۿ]/g, "");
  if (/[^\x00-\x7f]/.test(t)) return t; // non-latin: compare as-is
  t = t.replace(/ph/g, "f").replace(/ou|oo|uu/g, "u").replace(/kh/g, "k").replace(/sh/g, "s").replace(/th/g, "t");
  t = t.split("").map((c) => MAP[c] ?? c).join("");
  const first = t[0] ?? "";
  t = first + t.slice(1).replace(/[aeiou]/g, "");
  return t.replace(/(.)\1+/g, "$1");
}

export function lev(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

const toks = (s: string) => s.toLowerCase().split(/[^a-z0-9ঀ-৿؀-ۿ]+/).filter(Boolean);

/** 0 = no match, higher = better. Compares a typed phrase with one candidate text (name + tags etc.). */
export function fuzzyScore(query: string, candidate: string): number {
  const qt = toks(query).filter((t) => t.length >= 2);
  const ct = toks(candidate);
  if (!qt.length || !ct.length) return 0;
  const ck = ct.map(soundKey);
  let total = 0;
  for (const q of qt) {
    const qk = soundKey(q);
    let best = 0;
    ct.forEach((c, i) => {
      if (c === q) best = Math.max(best, 4);
      else if (c.startsWith(q) || (q.length >= 4 && c.includes(q))) best = Math.max(best, 3);
      else if (q.length >= 4 && c.length >= 4 && qk.length >= 3 && ck[i] === qk) best = Math.max(best, 3);
      else if (q.length >= 4 && lev(q, c) <= (q.length >= 7 || (c.length >= 5 && q[0] === c[0]) ? 2 : 1)) best = Math.max(best, 2);
      else if (q.length >= 5 && c.length >= 5 && qk.length >= 4 && lev(qk, ck[i]) <= 1) best = Math.max(best, 2);
    });
    if (best === 0) return 0; // every typed word must find something
    total += best;
  }
  return total / qt.length;
}

export function rankFuzzy<T>(query: string, items: T[], text: (x: T) => string, limit = 8): T[] {
  return items
    .map((x) => [fuzzyScore(query, text(x)), x] as const)
    .filter(([s]) => s > 0)
    .sort((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map(([, x]) => x);
}
