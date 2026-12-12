import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const BN = /[ঀ-৿]/;

/**
 * Bangla spelling of product / company names (by sound, not meaning), e.g.
 * "Harafain" -> "হারাফাইন", "Dew Ulba 240ml*24" -> "ডিউ উলবা 240ml*24".
 * Results are kept in name_translations so each name is asked from the AI only once.
 */
export const translateNames = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ names: z.array(z.string().min(1).max(200)).max(80), lang: z.enum(["bn"]) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const names = [...new Set(data.names.map((n) => n.trim()).filter(Boolean))];
    const out: Record<string, string> = {};
    if (!names.length) return { map: out };
    const { data: cached } = await db.from("name_translations").select("src,out").eq("lang", data.lang).in("src", names);
    for (const r of cached ?? []) out[r.src] = r.out;
    // Nothing to spell: names already in Bangla or without letters.
    for (const n of names) if (!out[n] && (!/[A-Za-z؀-ۿ]/.test(n) || BN.test(n))) out[n] = n;
    const missing = names.filter((n) => !out[n]).slice(0, 40);
    if (!missing.length) return { map: out };

    const { aiFreeThenClaude, parseJsonLoose } = await import("@/lib/ai.server");
    const system =
      "You write shop product names and company names in Bengali (Bangla) script for a shop owner in Saudi Arabia. " +
      "Rules: (1) Spell brand, product and company names by SOUND in Bangla letters (transliterate), do not translate their meaning: 'Harafain' -> 'হারাফাইন', 'Dew Ulba' -> 'ডিউ উলবা', 'Almarai' -> 'আলমারাই', 'FiFi Chocolate' -> 'ফিফি চকলেট', 'Al Taj Automatic Bakery' -> 'আল তাজ অটোমেটিক বেকারি'. " +
      "(2) Common words use the usual Bangla spelling of the English word: Chocolate=চকলেট, Bakery=বেকারি, Trading=ট্রেডিং, Company=কোম্পানি, Water=ওয়াটার, Juice=জুস, Milk=মিল্ক. " +
      "(3) Keep numbers, sizes, units and symbols exactly as written in Latin (240ml, 1.5L, *24, x12, 500g, %). " +
      "(4) Arabic-script names: write how they sound in Bangla. " +
      '(5) Return ONLY JSON {"items":["...", "..."]} with one answer per input, same order and same count.';
    const user = "Names:\n" + missing.map((n, i) => `${i + 1}. ${n}`).join("\n");
    const parse = (t: string): string[] => { try { const j = parseJsonLoose(t); return Array.isArray(j?.items) ? j.items.map((x: any) => String(x ?? "").trim()) : []; } catch { return []; } };
    const good = (t: string) => { const a = parse(t); return a.length === missing.length && a.every((x) => BN.test(x)); };
    let items: string[] = [];
    try {
      const r = await aiFreeThenClaude({ system, user, maxTokens: 60 + missing.length * 40, tier: "fast", feature: "Bangla names", userId: (context as any).userId }, good);
      items = parse(r.text);
      const rows = missing.map((src, i) => ({ src, lang: data.lang, out: items[i], by: r.by })).filter((x) => x.out && BN.test(x.out));
      if (rows.length) await db.from("name_translations").upsert(rows, { onConflict: "src,lang" });
      for (const x of rows) out[x.src] = x.out;
    } catch { /* AI not available: names stay as they are */ }
    return { map: out };
  });
