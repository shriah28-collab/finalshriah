import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { riyadhMonth } from "@/lib/riyadh-time";

// Server-only: image search sources, credit-saving rules, cache and the library of saved pictures.
// API keys live in public.image_search_providers (service_role only) and never reach the browser.

export type Suggestion = { thumbnail: string; image: string; title: string; source: string; width?: number; height?: number };
export type ProviderName = "serper" | "serpapi" | "brave" | "duckduckgo" | "bing";
export const PROVIDERS: ProviderName[] = ["serper", "serpapi", "brave", "duckduckgo", "bing"];
export const PROVIDER_LABEL: Record<ProviderName, string> = {
  serper: "Serper (Google Images)", serpapi: "SerpApi (Google Images)", brave: "Brave Search", duckduckgo: "DuckDuckGo", bing: "Bing (free, built-in)",
};
const NEEDS_KEY: Record<ProviderName, boolean> = { serper: true, serpapi: true, brave: true, duckduckgo: false, bing: false };

const db = supabaseAdmin as any;
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const OFF_UA = "ShriahERP/1.0 (product image lookup)";

export type ProviderRow = {
  provider: ProviderName; enabled: boolean; api_key: string | null; priority: number; credit_limit: number | null;
  used_month: string | null; used_count: number; balance: number | null; balance_at: string | null; last_error: string | null;
};
export type SearchSettings = { auto_fallback: boolean; cache_days: number; results_per_search: number };

export async function loadProviders(): Promise<ProviderRow[]> {
  const { data } = await db.from("image_search_providers").select("*").order("priority", { ascending: true });
  const rows = ((data ?? []) as ProviderRow[]).map((r) => {
    // Older setup: keys saved as Cloudflare secrets still work when no key is saved in the app.
    const env = r.provider === "serper" ? process.env.SERPER_API_KEY : r.provider === "brave" ? process.env.BRAVE_API_KEY : undefined;
    return { ...r, api_key: r.api_key || env || null };
  });
  return rows;
}
export async function loadSettings(): Promise<SearchSettings> {
  const { data } = await db.from("image_search_settings").select("auto_fallback,cache_days,results_per_search").eq("id", 1).maybeSingle();
  return { auto_fallback: data?.auto_fallback ?? false, cache_days: data?.cache_days ?? 30, results_per_search: data?.results_per_search ?? 10 };
}

/** Used this month, with the counter reset on the 1st (Saudi time). */
export function usedThisMonth(r: ProviderRow): number { return r.used_month === riyadhMonth() ? r.used_count : 0; }
export function limitReached(r: ProviderRow): boolean { return r.credit_limit != null && r.credit_limit > 0 && usedThisMonth(r) >= r.credit_limit; }
export function isUsable(r: ProviderRow): boolean {
  return r.enabled && (!NEEDS_KEY[r.provider] || !!r.api_key) && !limitReached(r);
}

async function recordUse(r: ProviderRow, patch: { balance?: number | null; spent?: number; error?: string | null } = {}) {
  const month = riyadhMonth();
  const used = (r.used_month === month ? r.used_count : 0) + 1;
  const upd: Record<string, unknown> = { used_month: month, used_count: used, last_error: patch.error ?? null, updated_at: new Date().toISOString() };
  if (patch.balance != null) { upd.balance = patch.balance; upd.balance_at = new Date().toISOString(); }
  else if (patch.spent && r.balance != null) { upd.balance = Math.max(0, r.balance - patch.spent); upd.balance_at = new Date().toISOString(); }
  await db.from("image_search_providers").update(upd).eq("provider", r.provider);
}
async function recordError(r: ProviderRow, msg: string) {
  await db.from("image_search_providers").update({ last_error: msg.slice(0, 200), updated_at: new Date().toISOString() }).eq("provider", r.provider);
}

/** Cache / library key: lower-case words only, so "Almarai  Milk 1L" and "almarai milk 1l" are the same request. */
export function normalizeKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9؀-ۿঀ-৿]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Keeps only results whose title/address mention enough of the searched words. */
export function relevant(query: string, text: string): boolean {
  const stop = new Set(["product", "package", "packaging", "the", "and", "for", "with", "white", "background"]);
  const tokens = query.toLowerCase().split(/[^a-z0-9؀-ۿ]+/).filter((t) => t.length >= 3 && !stop.has(t) && !/^\d+[a-z]*$/.test(t));
  if (!tokens.length) return true;
  const hay = text.toLowerCase();
  const hits = tokens.filter((t) => hay.includes(t)).length;
  if (tokens.length >= 2 && !hay.includes(tokens[0])) return false;
  return hits >= Math.ceil(tokens.length / 2);
}

// ---------- the sources ----------
type Call = { items: Suggestion[]; balance?: number | null; spent?: number };

async function serperCall(key: string, q: string, n: number): Promise<Call> {
  const res = await fetch("https://google.serper.dev/images", {
    method: "POST", headers: { "X-API-KEY": key, "Content-Type": "application/json" },
    body: JSON.stringify({ q, num: Math.min(10, n), gl: "sa", hl: "en" }), signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Serper answered ${res.status}`);
  const j: any = await res.json().catch(() => null);
  const credits = Number(j?.credits);
  const items = ((j?.images ?? []) as any[])
    .filter((r) => r?.imageUrl && /^https?:\/\//.test(r.imageUrl) && (Number(r.imageWidth) || 400) >= 300 && (Number(r.imageHeight) || 400) >= 300)
    .map((r) => ({ thumbnail: String(r.thumbnailUrl || r.imageUrl), image: String(r.imageUrl), title: String(r.title ?? ""), source: "Google (Serper)", width: r.imageWidth, height: r.imageHeight }));
  // Serper's "credits" field is what THIS search cost, not what is left.
  return { items, spent: Number.isFinite(credits) && credits > 0 ? credits : 1 };
}

async function serpapiCall(key: string, q: string, n: number): Promise<Call> {
  const res = await fetch(`https://serpapi.com/search.json?engine=google_images&q=${encodeURIComponent(q)}&hl=en&gl=sa&ijn=0&api_key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`SerpApi answered ${res.status}`);
  const j: any = await res.json().catch(() => null);
  if (j?.error) throw new Error(String(j.error).slice(0, 120));
  const items = ((j?.images_results ?? []) as any[])
    .filter((r) => r?.original && /^https?:\/\//.test(r.original) && (Number(r.original_width) || 400) >= 300 && (Number(r.original_height) || 400) >= 300)
    .slice(0, Math.max(n, 10))
    .map((r) => ({ thumbnail: String(r.thumbnail || r.original), image: String(r.original), title: String(r.title ?? ""), source: "Google (SerpApi)", width: r.original_width, height: r.original_height }));
  return { items };
}

async function braveCall(key: string, q: string, n: number): Promise<Call> {
  const res = await fetch(`https://api.search.brave.com/res/v1/images/search?q=${encodeURIComponent(q)}&count=${Math.min(20, n)}&safesearch=strict`, {
    headers: { "X-Subscription-Token": key, Accept: "application/json" }, signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Brave answered ${res.status}`);
  // "X-RateLimit-Remaining: 1, 1999" = per-second, per-month. The last number is what is left this month.
  const rem = (res.headers.get("x-ratelimit-remaining") ?? "").split(",").map((x) => Number(x.trim())).filter((x) => Number.isFinite(x));
  const j: any = await res.json().catch(() => null);
  const items = ((j?.results ?? []) as any[])
    .filter((r) => r?.properties?.url && /^https?:\/\//.test(r.properties.url))
    .map((r) => ({ thumbnail: String(r.thumbnail?.src || r.properties.url), image: String(r.properties.url), title: String(r.title ?? ""), source: "Brave", width: r.properties?.width, height: r.properties?.height }));
  return { items, balance: rem.length ? rem[rem.length - 1] : undefined };
}

async function ddgCall(q: string, n: number): Promise<Call> {
  const h = await fetch(`https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
  const html = await h.text();
  const m = html.match(/vqd=["']?(\d-[0-9-]+)["']?/) || html.match(/vqd=([0-9-]+)/);
  if (!m) throw new Error("DuckDuckGo blocked this server");
  const res = await fetch(`https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(q)}&vqd=${m[1]}&f=,,,,,&p=1`, {
    headers: { "User-Agent": UA, Referer: "https://duckduckgo.com/", Accept: "application/json" }, signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`DuckDuckGo answered ${res.status}`);
  const j: any = await res.json().catch(() => null);
  return { items: ((j?.results ?? []) as any[]).slice(0, n * 2).map((r) => ({ thumbnail: r.thumbnail, image: r.image, title: r.title ?? "", source: "DuckDuckGo", width: r.width, height: r.height })) };
}

async function bingCall(q: string, n: number): Promise<Call> {
  const qft = "&qft=" + encodeURIComponent("+filterui:imagesize-large+filterui:photo-photo");
  const res = await fetch(`https://www.bing.com/images/search?q=${encodeURIComponent(q)}&form=IRFLTR&first=1&count=35&setlang=en-US&cc=US&adlt=off${qft}`, {
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", Accept: "text/html" }, signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Bing answered ${res.status}`);
  const html = await res.text();
  const out: Suggestion[] = [];
  const re = /\sm="(\{[^"]*murl[^"]*\})"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < n * 2) {
    try {
      const j = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
      if (j?.murl && /^https?:\/\//.test(j.murl)) out.push({ thumbnail: String(j.turl || j.murl), image: String(j.murl), title: String(j.t ?? ""), source: "Bing" });
    } catch { /* skip */ }
  }
  if (out.length) return { items: out };
  // Last free resort: openly licensed photos.
  const r2 = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=${Math.min(20, n * 2)}&mature=false`, { headers: { "User-Agent": OFF_UA, Accept: "application/json" }, signal: AbortSignal.timeout(7000) });
  if (!r2.ok) throw new Error(`Bing/Openverse found nothing (${r2.status})`);
  const j2: any = await r2.json().catch(() => null);
  return { items: ((j2?.results ?? []) as any[]).filter((r) => r?.url).map((r) => ({ thumbnail: String(r.thumbnail || r.url), image: String(r.url), title: String(r.title ?? ""), source: "Openverse" })) };
}

async function callProvider(r: ProviderRow, q: string, n: number): Promise<Call> {
  switch (r.provider) {
    case "serper": return serperCall(r.api_key!, q, n);
    case "serpapi": return serpapiCall(r.api_key!, q, n);
    case "brave": return braveCall(r.api_key!, q, n);
    case "duckduckgo": return ddgCall(q, n);
    default: return bingCall(q, n);
  }
}

// ---------- balances (no search is spent) ----------
export async function fetchBalance(r: ProviderRow): Promise<number | null> {
  try {
    if (r.provider === "serper" && r.api_key) {
      const res = await fetch("https://google.serper.dev/account", { headers: { "X-API-KEY": r.api_key }, signal: AbortSignal.timeout(6000) });
      if (!res.ok) return null;
      const j: any = await res.json().catch(() => null); const b = Number(j?.balance);
      return Number.isFinite(b) ? b : null;
    }
    if (r.provider === "serpapi" && r.api_key) {
      const res = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(r.api_key)}`, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return null;
      const j: any = await res.json().catch(() => null);
      const b = Number(j?.total_searches_left ?? j?.plan_searches_left);
      return Number.isFinite(b) ? b : null;
    }
  } catch { /* ignore */ }
  return null;
}
export async function refreshBalances(): Promise<void> {
  for (const r of await loadProviders()) {
    if (r.provider !== "serper" && r.provider !== "serpapi") continue;
    if (!r.api_key) continue;
    const b = await fetchBalance(r);
    if (b != null) await db.from("image_search_providers").update({ balance: b, balance_at: new Date().toISOString(), last_error: null }).eq("provider", r.provider);
  }
}

// ---------- smart query ----------
/** One good query the first time: English brand + type + size, plus "white background" for clean photos. */
async function smartQuery(text: string, userId?: string): Promise<string> {
  let q = text.trim();
  if (/[^\x00-\x7f]/.test(q)) {
    // Arabic / Bengali names: let AI turn it into an English phrase once (before spending a search).
    try {
      const { aiComplete, parseJsonLoose } = await import("@/lib/ai.server");
      const out = await aiComplete({
        system: "You help find a product photo on the web. Turn the product name (may be Arabic, Bengali, English or mixed, may have typos) into the best SHORT English image-search phrase: brand + product type + size if given. Use the real brand spelling. Answer ONLY JSON {\"q\":\"...\"}.",
        user: q, maxTokens: 80, tier: "fast", provider: "free", feature: "Find image", userId,
      });
      const r = String(parseJsonLoose(out)?.q ?? "").trim();
      if (r.length >= 3 && r.length <= 120) q = r;
    } catch { /* keep the original text */ }
  }
  return /white background|product/i.test(q) ? q : `${q} product white background`;
}

// ---------- library + cache ----------
async function fromLibrary(key: string): Promise<Suggestion[]> {
  if (!key) return [];
  const { data } = await db.from("image_library").select("url,title").eq("query_key", key).order("created_at", { ascending: false }).limit(6);
  return ((data ?? []) as any[]).map((r) => ({ thumbnail: r.url, image: r.url, title: r.title ?? "", source: "Saved before" }));
}
export async function addToLibrary(queryText: string, url: string, title?: string | null) {
  const key = normalizeKey(queryText);
  if (!key) return;
  await db.from("image_library").upsert({ query_key: key, url, title: title ?? null }, { onConflict: "url" });
}
async function fromCache(key: string, days: number): Promise<{ results: Suggestion[]; provider: string | null } | null> {
  const { data } = await db.from("image_search_cache").select("results,provider,created_at").eq("query_key", key).maybeSingle();
  if (!data) return null;
  if (Date.now() - new Date(data.created_at).getTime() > days * 86_400_000) return null;
  return { results: data.results as Suggestion[], provider: data.provider ?? null };
}
async function toCache(key: string, provider: string, results: Suggestion[]) {
  if (!key || !results.length) return;
  await db.from("image_search_cache").upsert({ query_key: key, provider, results, created_at: new Date().toISOString() }, { onConflict: "query_key" });
}
export async function clearCache() { await db.from("image_search_cache").delete().neq("query_key", ""); }

// ---------- the search ----------
export type SearchResult = {
  suggestions: Suggestion[];
  from: "library" | "cache" | "api" | "none";
  used: ProviderName | null;
  next: ProviderName | null; // the next source the person may try by hand
  note: string;
  allOff?: boolean;
};
const inflight = new Map<string, Promise<SearchResult>>();

const MIN_GOOD = 3;

export function searchImages(input: { text: string; barcode?: string; provider?: ProviderName; userId?: string; force?: boolean }): Promise<SearchResult> {
  const text = (input.text || input.barcode || "").trim();
  const key = normalizeKey(text);
  const flight = `${key}|${input.provider ?? ""}`;
  const running = inflight.get(flight);
  if (running) return running; // the same request twice = one search
  const job = run(text, key, input).finally(() => inflight.delete(flight));
  inflight.set(flight, job);
  return job;
}

async function run(text: string, key: string, input: { barcode?: string; provider?: ProviderName; userId?: string; force?: boolean }): Promise<SearchResult> {
  if (!key) return { suggestions: [], from: "none", used: null, next: null, note: "Type a name, barcode or brand." };
  const settings = await loadSettings();
  const rows = await loadProviders();
  const manual = !!input.provider;

  let seen: Suggestion[] = [];
  let firstFrom: SearchResult["from"] = "none";
  let firstProvider: ProviderName | null = null;

  if (!manual) {
    const lib = await fromLibrary(key);
    if (lib.length >= MIN_GOOD) return { suggestions: lib, from: "library", used: null, next: null, note: "Pictures you saved before. No search credit used." };
    const c = await fromCache(key, settings.cache_days);
    if (c && c.results.length >= MIN_GOOD) return { suggestions: [...lib, ...c.results].slice(0, 20), from: "cache", used: (c.provider as ProviderName) ?? null, next: nextAfter(rows, (c.provider as ProviderName) ?? null), note: "Found earlier. No search credit used." };
    seen = [...lib];
  } else {
    const c = input.force ? null : await fromCache(key, settings.cache_days);
    if (c) { seen = c.results; firstFrom = "cache"; firstProvider = (c.provider as ProviderName) ?? null; }
  }

  if (!manual && !rows.some((r) => r.enabled)) {
    return { suggestions: seen.slice(0, 20), from: seen.length ? "library" : "none", used: null, next: null, allOff: true, note: "All search sources are off, so no new results. Turn one on in Settings → Find Image." };
  }

  const q = await smartQuery(text, input.userId);
  const queue = manual ? rows.filter((r) => r.provider === input.provider && (input.force ? (!NEEDS_KEY[r.provider] || !!r.api_key) : isUsable(r))) : rows.filter(isUsable);
  const notes: string[] = [];
  let used: ProviderName | null = firstProvider;
  let lastTried: ProviderName | null = manual ? input.provider! : null;

  for (const r of queue) {
    lastTried = r.provider;
    try {
      const call = await callProvider(r, q, settings.results_per_search);
      const good = call.items.filter((x) => x.thumbnail && x.image && (input.force || relevant(text, `${x.title} ${x.source} ${x.image}`)) && !seen.some((y) => y.image === x.image));
      await recordUse(r, { balance: call.balance, spent: call.spent });
      if (good.length) { seen = [...seen, ...good]; used = r.provider; }
      else notes.push(`${PROVIDER_LABEL[r.provider]} found no good picture.`);
      if (seen.length >= MIN_GOOD) break;
      // Few results: a second search only happens when auto-fallback is ON (otherwise the person taps "Try next source").
      if (!settings.auto_fallback) break;
    } catch (e: any) {
      // A failed call normally costs nothing, so moving on to the next source is safe.
      const msg = String(e?.message ?? e);
      await recordError(r, msg);
      notes.push(`${PROVIDER_LABEL[r.provider]}: ${msg}`);
    }
  }

  if (!queue.length) notes.push(manual ? "That source is off, has no key, or its credit limit is reached." : "No search source is ready. Turn one on in Settings → Find Image.");
  if (seen.length && used && !input.force) await toCache(key, used, seen);
  return {
    suggestions: seen.slice(0, 20),
    from: seen.length ? (firstFrom === "cache" && used === firstProvider ? "cache" : "api") : "none",
    used,
    next: nextAfter(rows, lastTried),
    note: notes.join(" "),
  };
}

/** The usable source after `current` in the person's order (for the "Try next source" button). */
function nextAfter(rows: ProviderRow[], current: ProviderName | null): ProviderName | null {
  const usable = rows.filter(isUsable).map((r) => r.provider);
  if (!usable.length) return null;
  if (!current) return null;
  const i = usable.indexOf(current);
  if (i === -1) return usable[0] ?? null;
  return usable[i + 1] ?? null;
}
