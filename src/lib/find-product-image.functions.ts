import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const BUCKET = "shop-product-images";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

async function getVqd(query: string): Promise<string | null> {
  const res = await fetch(`https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(6000),
  });
  const html = await res.text();
  const m = html.match(/vqd=["']?(\d-[0-9-]+)["']?/) || html.match(/vqd=([0-9-]+)/);
  return m ? m[1] : null;
}

type Suggestion = { thumbnail: string; image: string; title: string; source: string; width?: number; height?: number };

async function ddgSearch(query: string, limit: number): Promise<Suggestion[]> {
  const vqd = await getVqd(query);
  if (!vqd) throw new Error("blocked");
  const url = `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${vqd}&f=,,,,,&p=1`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      "Referer": "https://duckduckgo.com/",
      "Accept": "application/json",
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`http ${res.status}`);
  const json: any = await res.json().catch(() => null);
  const results = (json?.results ?? []) as any[];
  return results.slice(0, limit).map((r) => ({
    thumbnail: r.thumbnail,
    image: r.image,
    title: r.title ?? "",
    source: r.source ?? r.url ?? "",
    width: r.width,
    height: r.height,
  }));
}


// Open Food Facts: free product database with packaging photos (works from server IPs, no key needed).
const OFF_FIELDS = "code,product_name,brands,image_front_small_url,image_front_url,image_url";
const OFF_UA = "ShriahERP/1.0 (product image lookup)";

function offToSuggestion(p: any): Suggestion | null {
  const full = p?.image_front_url || p?.image_url;
  const thumb = p?.image_front_small_url || full;
  if (!full || !thumb) return null;
  return {
    thumbnail: String(thumb),
    image: String(full),
    title: [p.brands, p.product_name].filter(Boolean).join(" · ") || String(p.code ?? ""),
    source: "Open Food Facts",
  };
}

async function offByBarcode(code: string): Promise<Suggestion[]> {
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`, {
    headers: { "User-Agent": OFF_UA, Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`http ${res.status}`);
  const j: any = await res.json().catch(() => null);
  const s = j?.status === 1 ? offToSuggestion(j.product) : null;
  return s ? [s] : [];
}

async function offSearch(query: string, limit: number): Promise<Suggestion[]> {
  const res = await fetch(
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=${Math.min(24, limit * 3)}&fields=${OFF_FIELDS}`,
    { headers: { "User-Agent": OFF_UA, Accept: "application/json" }, signal: AbortSignal.timeout(7000) },
  );
  if (!res.ok) throw new Error(`http ${res.status}`);
  const j: any = await res.json().catch(() => null);
  return ((j?.products ?? []) as any[]).map(offToSuggestion).filter((x): x is Suggestion => !!x).slice(0, limit);
}

// Openverse: openly licensed photos (no key). Used as a last resort for products Open Food Facts does not have.
async function openverseSearch(query: string, limit: number): Promise<Suggestion[]> {
  const res = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=${Math.min(20, limit * 2)}&mature=false`, {
    headers: { "User-Agent": OFF_UA, Accept: "application/json" },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`http ${res.status}`);
  const j: any = await res.json().catch(() => null);
  return ((j?.results ?? []) as any[])
    .filter((r) => r?.url && (r?.thumbnail || r?.url))
    .map((r) => ({ thumbnail: String(r.thumbnail || r.url), image: String(r.url), title: String(r.title ?? ""), source: "Openverse" }))
    .slice(0, limit);
}

// Bing image search page (public HTML). Best effort: works from most server IPs, silently skipped if blocked.
/** Keeps only results whose title/address mention enough of the searched words (Bing sometimes returns unrelated default pictures). */
function relevant(query: string, text: string): boolean {
  const stop = new Set(["product", "package", "packaging", "the", "and", "for", "with"]);
  const tokens = query.toLowerCase().split(/[^a-z0-9\u0600-\u06ff]+/).filter((t) => t.length >= 3 && !stop.has(t) && !/^\d+[a-z]*$/.test(t));
  if (!tokens.length) return true;
  const hay = text.toLowerCase();
  const hits = tokens.filter((t) => hay.includes(t)).length;
  // The first word is normally the brand: a picture that does not mention it is almost never the right product.
  if (tokens.length >= 2 && !hay.includes(tokens[0])) return false;
  return hits >= Math.ceil(tokens.length / 2);
}

async function bingSearch(query: string, limit: number, clean = true, extra = ""): Promise<Suggestion[]> {
  // "large" + "photo" filters give clean, big product pictures instead of tiny thumbnails.
  const qft = clean ? "&qft=" + encodeURIComponent("+filterui:imagesize-large+filterui:photo-photo") : "";
  const res = await fetch(`https://www.bing.com/images/search?q=${encodeURIComponent(extra ? `${query} ${extra}` : query)}&form=IRFLTR&first=1&count=35&setlang=en-US&cc=US&adlt=off${qft}`, {
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", Accept: "text/html" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`http ${res.status}`);
  const html = await res.text();
  const out: Suggestion[] = [];
  let raw = 0;
  let sample = "";
  const re = /\sm="(\{[^"]*murl[^"]*\})"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < limit) {
    try {
      const j = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
      raw++;
      if (!sample) sample = `${String(j.t ?? "").slice(0, 40)} | ${String(j.murl ?? "").slice(0, 60)}`;
      if (j?.murl && /^https?:\/\//.test(j.murl) && relevant(query, `${j.t ?? ""} ${j.desc ?? ""} ${j.purl ?? ""} ${j.murl}`)) out.push({ thumbnail: String(j.turl || j.murl), image: String(j.murl), title: String(j.t ?? ""), source: "Bing" });
    } catch { /* skip bad entry */ }
  }
  if (!out.length) throw new Error(`raw ${raw}, kept 0, ex: ${sample}`);
  return out;
}

// Open Food Facts' newer search service is much more stable than the old search.pl.
async function offSearchV2(query: string, limit: number): Promise<Suggestion[]> {
  const res = await fetch(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(query)}&page_size=${Math.min(24, limit * 3)}&fields=code,product_name,brands,image_front_small_url,image_front_url,image_url`, {
    headers: { "User-Agent": OFF_UA, Accept: "application/json" },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`http ${res.status}`);
  const j: any = await res.json().catch(() => null);
  return ((j?.hits ?? []) as any[]).map(offToSuggestion).filter((x): x is Suggestion => !!x).slice(0, limit);
}

/** "Almarai Milk 360ml" -> ["Almarai Milk 360ml", "Almarai Milk", "Almarai"] so a too-specific name still finds something. */
function simplerQueries(q: string): string[] {
  const words = q.split(/\s+/).filter(Boolean);
  const noSize = words.filter((w) => !/\d/.test(w));
  const list = [q, noSize.join(" "), noSize.slice(0, 2).join(" "), noSize.slice(0, 1).join(" ")];
  return [...new Set(list.map((x) => x.trim()).filter((x) => x.length >= 3))];
}


// Paid/free-tier image search APIs: stable and not blocked like scraping. Used first when a key is set in Cloudflare.
//  SERPER_API_KEY  -> Google Images (serper.dev)      BRAVE_API_KEY -> Brave Search images
async function serperSearch(query: string, limit: number): Promise<Suggestion[]> {
  const key = process.env.SERPER_API_KEY;
  if (!key) throw new Error("no SERPER_API_KEY");
  const res = await fetch("https://google.serper.dev/images", {
    method: "POST",
    headers: { "X-API-KEY": key, "Content-Type": "application/json" },
    body: JSON.stringify({ q: query, num: 10, gl: "sa", hl: "en" }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`serper http ${res.status}`);
  const j: any = await res.json().catch(() => null);
  return ((j?.images ?? []) as any[])
    .filter((r) => r?.imageUrl && /^https?:\/\//.test(r.imageUrl) && (Number(r.imageWidth) || 400) >= 300 && (Number(r.imageHeight) || 400) >= 300)
    .map((r) => ({ thumbnail: String(r.thumbnailUrl || r.imageUrl), image: String(r.imageUrl), title: String(r.title ?? ""), source: "Google", width: r.imageWidth, height: r.imageHeight }));
}

async function braveSearch(query: string, limit: number): Promise<Suggestion[]> {
  const key = process.env.BRAVE_API_KEY;
  if (!key) throw new Error("no BRAVE_API_KEY");
  const res = await fetch(`https://api.search.brave.com/res/v1/images/search?q=${encodeURIComponent(query)}&count=${Math.min(50, limit * 4)}&safesearch=strict`, {
    headers: { "X-Subscription-Token": key, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`brave http ${res.status}`);
  const j: any = await res.json().catch(() => null);
  return ((j?.results ?? []) as any[])
    .filter((r) => r?.properties?.url && /^https?:\/\//.test(r.properties.url))
    .map((r) => ({ thumbnail: String(r.thumbnail?.src || r.properties.url), image: String(r.properties.url), title: String(r.title ?? ""), source: "Brave", width: r.properties?.width, height: r.properties?.height }));
}

type SearchInput = { name?: string; barcode?: string; brand?: string; itemCode?: string; query?: string; limit: number };

async function doSearch(input: SearchInput): Promise<{ suggestions: Suggestion[]; report: string }> {
    const queries: string[] = [];
    if (input.query?.trim()) queries.push(input.query.trim());
    if (input.barcode?.trim()) queries.push(`${input.barcode.trim()} product packaging`);
    const nameParts = [input.brand, input.name].filter(Boolean).join(" ").trim();
    if (nameParts) queries.push(`${nameParts} product package white background`);
    if (input.itemCode?.trim() && !nameParts) queries.push(input.itemCode.trim());

    const out: Suggestion[] = [];
    const add = (list: Suggestion[]) => {
      for (const x of list) {
        if (out.length >= input.limit) break;
        if (!x.thumbnail || !x.image || out.find((y) => y.image === x.image)) continue;
        out.push(x);
      }
    };

    const report: string[] = [];
    const track = (name: string, job: Promise<Suggestion[]>) =>
      job.then((r) => { report.push(`${name}:${r.length}`); return r; }).catch((e) => { report.push(`${name}:${String(e?.message ?? e).slice(0, 160)}`); return [] as Suggestion[]; });
    const searchText = input.query?.trim() || [input.brand, input.name].filter(Boolean).join(" ").trim() || input.itemCode?.trim() || input.barcode?.trim() || "";

    // 0) Search APIs (if a key is set): best quality and reliable.
    if (searchText) {
      const q0 = `${simplerQueries(searchText)[0]} product white background`;
      for (const [name, fn] of [["google", serperSearch], ["brave", braveSearch]] as const) {
        if (out.length >= Math.min(4, input.limit)) break;
        if (name === "google" && !process.env.SERPER_API_KEY) continue;
        if (name === "brave" && !process.env.BRAVE_API_KEY) continue;
        add((await track(name, fn(q0, input.limit))).filter((x) => relevant(searchText, `${x.title} ${x.source} ${x.image}`)));
      }
    }

    // 1) Bing: clean, large product photos (best look for the website). Open Food Facts is no longer used.
    //    One request at a time (many parallel requests make Bing throttle us and return random pictures).
    if (searchText) {
      const variants = simplerQueries(searchText);
      const attempts: Array<[string, boolean, string]> = [[variants[0], true, "product white background"], [variants[0], false, "product"]];
      if (variants[1]) attempts.push([variants[1], true, "product white background"]);
      let n = 0;
      for (const [q, clean, extra] of attempts) {
        if (out.length >= Math.min(4, input.limit)) break;
        n++;
        add(await track(`bing${n}`, bingSearch(q, input.limit, clean, extra)));
      }
    }

    // 2) Only if Bing gave almost nothing: other free web sources, with a name check.
    if (out.length < 3 && searchText) {
      const jobs: Promise<Suggestion[]>[] = [];
      const variants = simplerQueries(searchText);
      variants.slice(0, 2).forEach((q, i) => jobs.push(track(`ov${i + 1}`, openverseSearch(q, input.limit * 2).then((l) => l.filter((x) => relevant(q, `${x.title} ${x.image}`)).slice(0, input.limit)))));
      const tried = new Set<string>();
      for (const q of queries) {
        if (tried.has(q)) continue;
        tried.add(q);
        jobs.push(track("ddg", ddgSearch(q, input.limit * 2).then((l) => l.filter((x) => relevant(q, `${x.title} ${x.source} ${x.image}`)).slice(0, input.limit))));
      }
      for (const r of await Promise.all(jobs)) add(r);
    }
    return { suggestions: out, report: report.join(", ") };
}

/** Turns a local/Arabic/Bengali/mixed product name into a short English web-image search phrase. */
async function rewriteQuery(name: string, userId: string | undefined, provider: "free" | "claude"): Promise<string> {
  const { aiComplete, parseJsonLoose } = await import("@/lib/ai.server");
  const out = await aiComplete({
    system:
      "You help find a product photo on the web. Turn the product name (may be Arabic, Bengali, English or mixed, may have typos) into the best SHORT English image-search phrase: brand + product type + size if given. " +
      'Use the real brand spelling. Answer ONLY JSON {"q":"..."}.',
    user: name, maxTokens: 80, tier: "fast", provider, feature: "Find image", userId,
  });
  const q = String(parseJsonLoose(out)?.q ?? "").trim();
  return q.length >= 3 && q.length <= 120 ? q : "";
}

export const searchProductImages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      name: z.string().max(200).optional(),
      barcode: z.string().max(64).optional(),
      brand: z.string().max(100).optional(),
      itemCode: z.string().max(64).optional(),
      query: z.string().max(200).optional(),
      limit: z.number().min(1).max(12).default(6),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    // 1) Free web sources first.
    let res = await doSearch(data);
    const want = Math.min(3, data.limit);
    if (res.suggestions.length >= want) return res;

    // 2) Too few real matches: let AI turn the name into a better English search phrase
    //    (free model first, Claude only if the free one gives nothing useful), then search again.
    const label = [data.brand, data.name, data.query].filter(Boolean).join(" ").trim();
    if (!label) return res;
    const uid = (context as any).userId as string | undefined;
    let q = "";
    try { q = await rewriteQuery(label, uid, "free"); } catch { /* try Claude next */ }
    if (!q || q.toLowerCase() === label.toLowerCase()) {
      try { q = await rewriteQuery(label, uid, "claude"); } catch { /* no key or failed */ }
    }
    if (!q || q.toLowerCase() === label.toLowerCase()) return res;
    const more = await doSearch({ limit: data.limit, query: q, barcode: data.barcode });
    const seen = new Set(res.suggestions.map((x) => x.image));
    const merged = [...res.suggestions, ...more.suggestions.filter((x) => !seen.has(x.image))].slice(0, data.limit);
    return { suggestions: merged, report: `${res.report} | retry "${q}": ${more.report}` };
  });

export const saveRemoteProductImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ url: z.string().url().max(2000) }).parse(input),
  )
  .handler(async ({ data }) => {
    const res = await fetch(data.url, { headers: { "User-Agent": UA, "Referer": "https://duckduckgo.com/" } });
    if (!res.ok) throw new Error(`Failed to fetch image (${res.status})`);
    const contentType = res.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) throw new Error("URL did not return an image");
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > 8 * 1024 * 1024) throw new Error("Image too large");

    const extGuess = contentType.split("/")[1]?.split(";")[0]?.toLowerCase() || "jpg";
    const ext = ["jpeg", "jpg", "png", "webp", "gif"].includes(extGuess) ? (extGuess === "jpeg" ? "jpg" : extGuess) : "jpg";
    const path = `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error: upErr } = await supabaseAdmin.storage.from(BUCKET).upload(path, buf, {
      contentType,
      cacheControl: "31536000",
      upsert: false,
    });
    if (upErr) throw new Error(upErr.message);
    const { data: pub } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path);
    return { url: pub.publicUrl };
  });


/** Remaining Serper (Google Images) credits, for the ShRiAh AI credit panel. */
export const serperAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const key = process.env.SERPER_API_KEY;
    if (!key) return { configured: false as const, balance: null as number | null, error: null as string | null };
    try {
      const res = await fetch("https://google.serper.dev/account", { headers: { "X-API-KEY": key }, signal: AbortSignal.timeout(6000) });
      if (!res.ok) return { configured: true as const, balance: null, error: `Serper answered ${res.status}` };
      const j: any = await res.json().catch(() => null);
      const b = Number(j?.balance);
      return { configured: true as const, balance: Number.isFinite(b) ? b : null, error: Number.isFinite(b) ? null : "Balance not returned" };
    } catch (e: any) {
      return { configured: true as const, balance: null, error: String(e?.message ?? e).slice(0, 120) };
    }
  });
