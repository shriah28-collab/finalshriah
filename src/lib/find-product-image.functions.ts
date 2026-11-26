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

export const saveRemoteProductImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ url: z.string().url().max(2000), queryText: z.string().max(200).optional(), title: z.string().max(200).optional() }).parse(input),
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
