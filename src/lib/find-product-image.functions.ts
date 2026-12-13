import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const BUCKET = "shop-product-images";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const providerEnum = z.enum(["serper", "serpapi", "brave", "duckduckgo", "bing"]);

/** One search. Order, cache, saved pictures and credit limits are decided in image-search.server.ts. */
export const searchProductImages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      name: z.string().max(200).optional(),
      barcode: z.string().max(64).optional(),
      brand: z.string().max(100).optional(),
      itemCode: z.string().max(64).optional(),
      query: z.string().max(200).optional(),
      provider: providerEnum.optional(), // "Try next source" (by hand)
      limit: z.number().min(1).max(20).optional(),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { searchImages } = await import("@/lib/image-search.server");
    const text = data.query?.trim() || [data.brand, data.name].filter(Boolean).join(" ").trim() || data.itemCode?.trim() || data.barcode?.trim() || "";
    const res = await searchImages({ text, barcode: data.barcode, provider: data.provider, userId: (context as any).userId as string | undefined });
    return { ...res, report: res.note };
  });

/** Picture type from the first bytes, for servers that send a wrong content-type. */
function sniffImage(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return "image/webp";
  return null;
}

/** Only public web addresses (no local or private network). */
function publicUrl(u: string): boolean {
  try {
    const x = new URL(u);
    if (x.protocol !== "https:" && x.protocol !== "http:") return false;
    const h = x.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h === "[::1]") return false;
    if (/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(h)) return false;
    return true;
  } catch { return false; }
}

/** Download a picture; null when the address gives no picture (blocked page, HTML, error). */
async function fetchImage(url: string): Promise<{ buf: Uint8Array; type: string } | null> {
  if (!publicUrl(url)) return null;
  try {
    const origin = new URL(url).origin;
    const res = await fetch(url, {
      headers: { "User-Agent": UA, "Accept": "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8", "Referer": origin + "/" },
      redirect: "follow",
    });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.byteLength || buf.byteLength > 8 * 1024 * 1024) return null;
    const header = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const type = header.startsWith("image/") && header !== "image/svg+xml" ? header : sniffImage(buf);
    return type ? { buf, type } : null;
  } catch { return null; }
}

export const saveRemoteProductImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      url: z.string().url().max(2000),
      fallbackUrl: z.string().url().max(2000).optional(),
      queryText: z.string().max(200).optional(),
      title: z.string().max(200).optional(),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    // Many shop sites block downloads of the full picture; then the search engine's preview copy is used.
    const got = (await fetchImage(data.url)) ?? (data.fallbackUrl ? await fetchImage(data.fallbackUrl) : null);
    if (!got) throw new Error("This picture's website blocks downloads. Please pick another picture.");
    const buf = got.buf;
    const contentType = got.type;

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
    // Remember it: the next search for the same product shows this picture first and spends no credit.
    if (data.queryText?.trim()) {
      try { const { addToLibrary } = await import("@/lib/image-search.server"); await addToLibrary(data.queryText, pub.publicUrl, data.title); } catch { /* best effort */ }
    }
    return { url: pub.publicUrl };
  });

/** Remaining Serper credits for the ShRiAh AI credit panel (key from Settings → Find Image or Cloudflare). */
export const serperAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { loadProviders, fetchBalance } = await import("@/lib/image-search.server");
    const r = (await loadProviders()).find((x) => x.provider === "serper");
    if (!r?.api_key) return { configured: false as const, balance: null as number | null, error: null as string | null };
    const b = await fetchBalance(r);
    return b == null ? { configured: true as const, balance: null, error: "Could not read the balance" } : { configured: true as const, balance: b, error: null as string | null };
  });
