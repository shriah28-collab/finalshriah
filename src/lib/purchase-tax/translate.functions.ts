import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { aiFreeThenClaude, parseJsonLoose, AiError } from "@/lib/ai.server";

const AR = /[؀-ۿ]/;
const LATIN = /[A-Za-z]/;
const clean = (t: string) => t.replace(/^["'`\s]+|["'`\s]+$/g, "").replace(/\s+/g, " ");

/**
 * Real company/supplier name translation, English <-> Arabic, for Saudi records.
 * Free model first (Cloudflare Workers AI); Claude only when the free answer is
 * missing or in the wrong language. The result must be fully in the target language.
 */
export const translateSupplierName = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      text: z.string().min(1).max(300),
      target: z.enum(["ar", "en"]),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const toArabic = data.target === "ar";
    const system =
      "You are an expert translator of Saudi company and supplier legal names between English and Arabic, as they appear on Saudi commercial registrations (CR), ZATCA/VAT certificates and invoices. " +
      "Rules: (1) If the company is a well-known Saudi/Gulf brand, use its real official name in the other language (e.g. 'Almarai Company' <-> 'شركة المراعي', 'Savola' <-> 'صافولا', 'Panda Retail Company' <-> 'شركة بنده للتجزئة', 'Nadec' <-> 'نادك', 'Al Othaim Markets' <-> 'أسواق العثيم'). " +
      "(2) Personal and brand names are transliterated by sound, never translated by meaning. " +
      "(3) Translate legal/business words correctly: Company=شركة, Establishment=مؤسسة, Trading=للتجارة, Contracting=للمقاولات, Foodstuff=للمواد الغذائية, Group=مجموعة, Limited/LLC=المحدودة / ذات مسؤولية محدودة, Est.=مؤسسة, Co.=شركة, Factory=مصنع, Markets=أسواق, International=الدولية, Gulf=الخليج, Saudi=السعودية. Arabic 'ال' prefix becomes 'Al'. " +
      "(4) Keep word order natural for the target language. Never add or drop words, legal forms or numbers. " +
      "(5) The answer must be written ONLY in the target language script (no leftover words from the source language). " +
      'Answer ONLY with JSON like {"translation":"..."}.';
    const user = `Translate this company name to ${toArabic ? "Arabic" : "English"}: ${data.text}`;
    const parse = (out: string) => {
      let t = "";
      try { t = String(parseJsonLoose(out)?.translation ?? ""); } catch { t = out; }
      return clean(t);
    };
    const good = (out: string) => {
      const t = parse(out);
      if (!t || t.startsWith("{") || t.includes("[object")) return false;
      if (t.toLowerCase() === data.text.trim().toLowerCase()) return false;
      // Whole answer must be in the target script (digits, '&', '.', '-' and '()' are fine).
      return toArabic ? AR.test(t) && !LATIN.test(t) : LATIN.test(t) && !AR.test(t);
    };
    try {
      const r = await aiFreeThenClaude(
        { system, user, maxTokens: 200, tier: "fast", feature: "Translate", userId: (context as any).userId },
        good,
      );
      const translation = parse(r.text);
      if (!translation) throw new Error("Translation service returned no result.");
      return { translation, by: r.by };
    } catch (e) {
      if (e instanceof AiError) throw new Error(e.message);
      throw e;
    }
  });
