// Price Compare search that forgives spelling mistakes and also looks at
// barcode, item codes / invoice names, company names, brand, category and Bangla names.
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { supabase } from "@/integrations/supabase/client";
import { cachedLocalName } from "@/lib/local-names";
import { loadMatchRules, searchProducts, type PCProduct } from "./queries";
import { close, prepareRules, type MatchRules } from "./fuzzy-match";
import { alike, voiceKey } from "./voice";
import { tagKey } from "./tags";

type Row = { p: PCProduct; name: string[]; extra: string[]; company: string[]; codes: string[]; said: string[]; phrases: Set<string> };
type Index = { rows: Row[]; rules: MatchRules; at: number };

let cache: Promise<Index> | null = null;
let cacheAt = 0;
let owner: string | undefined;

/** Call after a product is added / renamed so the next search sees it. */
export function resetSearchIndex() { cache = null; }

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9.\u0600-\u06FF\u0980-\u09FF]+/g, " ").trim();
function toks(s: string | null | undefined, r: MatchRules): string[] {
  if (!s) return [];
  return norm(s).split(" ").filter(Boolean).map((w) => r.syn.get(w) ?? w);
}

async function build(): Promise<Index> {
  const [prods, aliases, recs, ruleList, voice] = await Promise.all([
    searchProducts({ q: "", limit: Infinity }),
    fetchAllRows(() => (supabase as any).from("price_compare_name_aliases").select("product_id,invoice_name,item_code")),
    fetchAllRows(() => (supabase as any).from("price_compare_records").select("product_id,supplier_name")),
    loadMatchRules().catch(() => []),
    fetchAllRows(() => (supabase as any).from("price_compare_voice_aliases").select("product_id,heard")),
  ]);
  // AI tags (enabled only) + the user's own tags: searchable like names, and an exact phrase match ranks first.
  const tagRows = await fetchAllRows(() => (supabase as any).from("price_compare_ai_tags").select("product_id,tag_key").eq("enabled", true));
  if (recs.error) throw recs.error;
  const rules = prepareRules(ruleList);
  const extra = new Map<string, string[]>(), codes = new Map<string, string[]>(), cos = new Map<string, Set<string>>();
  for (const a of aliases.data ?? []) {
    if (a.invoice_name) (extra.get(a.product_id) ?? extra.set(a.product_id, []).get(a.product_id)!).push(a.invoice_name);
    if (a.item_code) (codes.get(a.product_id) ?? codes.set(a.product_id, []).get(a.product_id)!).push(String(a.item_code));
  }
  // Voice names (taught / learned): typing "kudrat" finds Code Red too
  const said = new Map<string, string[]>();
  for (const v of voice?.data ?? []) if (v.heard) (said.get(v.product_id) ?? said.set(v.product_id, []).get(v.product_id)!).push(v.heard);
  for (const r of recs.data ?? []) if (r.supplier_name) (cos.get(r.product_id) ?? cos.set(r.product_id, new Set()).get(r.product_id)!).add(r.supplier_name);
  const tags = new Map<string, string[]>();
  for (const t of tagRows.data ?? []) if (t.tag_key) (tags.get(t.product_id) ?? tags.set(t.product_id, []).get(t.product_id)!).push(String(t.tag_key));
  const rows: Row[] = prods.map((p) => ({
    p,
    name: toks(p.name, rules),
    extra: [...(extra.get(p.id) ?? []), ...(said.get(p.id) ?? []), p.brand, p.category, p.notes].flatMap((x) => toks(x, rules))
      .concat((tags.get(p.id) ?? []).flatMap((x) => toks(x, rules))),
    phrases: new Set(tags.get(p.id) ?? []),
    company: [...(cos.get(p.id) ?? [])].flatMap((x) => toks(x, rules)),
    codes: [p.barcode, ...(codes.get(p.id) ?? [])].filter(Boolean).map((c) => String(c).toUpperCase()),
    said: (said.get(p.id) ?? []).map((x) => voiceKey(x)),
  }));
  return { rows, rules, at: Date.now() };
}

async function index(): Promise<Index> {
  const { data, error } = await supabase.auth.getSession();
  const user = data.session?.user.id;
  if (error || !user) throw error ?? new Error("Not signed in");
  if (owner !== user || !cache || Date.now() - cacheAt > 60_000) {
    owner = user;
    cacheAt = Date.now();
    const task = build();
    cache = task;
    task.catch(() => { if (cache === task) cache = null; });
  }
  return cache;
}

/** How well one typed word matches a list of words (0…1). */
function wordHit(q: string, list: string[]): number {
  let best = 0;
  for (const t of list) {
    if (t === q) return 1;
    if (t.startsWith(q)) best = Math.max(best, 0.95);
    else if (q.length >= 3 && t.includes(q)) best = Math.max(best, 0.85);
    else if (q.length >= 4 && close(q, t)) best = Math.max(best, 0.75);
  }
  return best;
}

export async function smartSearch(q: string, opts: { category?: string | null; limit?: number } = {}): Promise<PCProduct[]> {
  const { rows, rules } = await index();
  const raw = q.trim();
  if (!raw) return rows.map((r) => r.p).slice(0, opts.limit ?? 200);
  const qt = toks(raw, rules).filter((w) => !rules.ignore.has(w));
  const digits = raw.replace(/\s/g, "").toUpperCase();
  const phraseKey = tagKey(raw);
  const out: { p: PCProduct; s: number }[] = [];
  for (const r of rows) {
    if (opts.category && r.p.category !== opts.category) continue;
    let s = 0;
    // barcode / item code typed or scanned
    if (digits.length >= 4 && r.codes.some((c) => c === digits)) s = 100;
    else if (digits.length >= 5 && r.codes.some((c) => c.includes(digits))) s = 50;
    if (!s && qt.length) {
      const bn = r.p.ar_reading?.trim() || cachedLocalName(r.p.name);
      const bnT = bn ? toks(bn, rules) : [];
      let sum = 0, missed = 0;
      for (const w of qt) {
        const h = Math.max(wordHit(w, r.name), wordHit(w, bnT), 0.9 * wordHit(w, r.extra), 0.7 * wordHit(w, r.company));
        if (h < 0.5) missed++;
        sum += h;
      }
      const allowMiss = Math.floor(qt.length / 3);
      if (missed <= allowMiss) s = sum / qt.length;
    }
    // taught / 👍 for (nearly) this phrase → always on top
    const qk = voiceKey(raw);
    if (qk && r.said.some((k) => k === qk || alike(k, qk) >= 0.85)) s = Math.max(s, 10);
    // exact AI tag phrase (e.g. "almarai banana milk" typed in full) → near the top
    if (phraseKey && r.phrases.has(phraseKey)) s = Math.max(s, 0.98);
    if (s >= 0.5) out.push({ p: r.p, s });
  }
  out.sort((a, b) => b.s - a.s || a.p.name.localeCompare(b.p.name));
  return out.slice(0, opts.limit ?? 200).map((x) => x.p);
}
