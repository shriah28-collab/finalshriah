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
    const missing = names.filter((n) => !out[n]).slice(0, 15);
    if (!missing.length) return { map: out };

    const { aiFreeThenClaude, parseJsonLoose } = await import("@/lib/ai.server");
    const system =
      "You write shop product and company names in Bengali (Bangla) letters for a shop owner in Saudi Arabia. " +
      "TRANSLITERATE by sound only. Never translate the meaning. " +
      "Examples: '7up Thoweel 245ml' -> '7up টওয়েল 245ml'. 'Harafain' -> 'হারাফাইন'. 'Dew Ulba 240ml*24' -> 'ডিউ উলবা 240ml*24'. " +
      "'Almarai Banana Milk 125ml ×18 pcs' -> 'আলমারাই ব্যানানা মিল্ক 125ml ×18 pcs'. 'ADAS RED GUMASH MASOOR DAL 15 KG' -> 'আদাস রেড গুমাশ মাসুর ডাল 15 KG'. " +
      "Rules: (1) Any word that contains a digit stays exactly as written in Latin (7up, 240ml, 1.5L, 15KG). " +
      "(2) Keep sizes, units and symbols exactly as written (ml, KG, L, pcs, x, ×, *, %). " +
      "(3) Words written in Latin letters become Bangla letters that sound the same. " +
      "(4) Arabic-script words: write how they sound in Bangla letters. " +
      "(5) Keep the same order and the same count. " +
      '(6) Return ONLY JSON {"items":["...", "..."]}.';
    const user = "Names:\n" + missing.map((n, i) => `${i + 1}. ${n}`).join("\n");
    const parse = (t: string): string[] => { try { const j = parseJsonLoose(t); return Array.isArray(j?.items) ? j.items.map((x: any) => String(x ?? "").trim()) : []; } catch { return []; } };
    const good = (t: string) => { const a = parse(t); return a.length === missing.length && a.every((x) => BN.test(x)); };
    let items: string[] = [];
    try {
      const r = await aiFreeThenClaude({ system, user, maxTokens: 300 + missing.length * 120, tier: "fast", feature: "Bangla names", userId: (context as any).userId }, good);
      items = parse(r.text);
      const rows = missing.map((src, i) => ({ src, lang: data.lang, out: items[i], by: r.by })).filter((x) => x.out && BN.test(x.out));
      if (rows.length) await db.from("name_translations").upsert(rows, { onConflict: "src,lang" });
      for (const x of rows) out[x.src] = x.out;
    } catch { /* AI not available: names stay as they are */ }
    return { map: out };
  });
