import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { aiComplete, parseJsonLoose, AiError } from "@/lib/ai.server";

/**
 * Translates a supplier/company name between English and Arabic for the
 * Purchase Tax Management supplier form. Uses the shared AI helper
 * (Claude when ANTHROPIC_API_KEY is set, otherwise Cloudflare Workers AI). Throws a clear error when the
 * service is unavailable so the UI can show a message instead of a fake
 * translation.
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
    const targetLang = data.target === "ar" ? "Arabic" : "English";
    const system =
      "You translate company and supplier legal names between English and Arabic for Saudi business records. " +
              "Rules: use the established official name of well-known Saudi/Gulf brands when it exists (e.g. 'Almarai Company' <-> 'شركة المراعي'). " +
              "Never translate a brand name into its literal meaning; transliterate proper nouns naturally with correct spelling. " +
              "Translate legal/business terms correctly (Company=شركة, Establishment=مؤسسة, Trading=للتجارة/التجارية, LLC/Limited=ذات مسؤولية محدودة) and keep their position natural for the target language. " +
              "Handle mixed Arabic/English input. Never add words, legal suffixes or information that are not in the original. " +
              "Return only the translated name." +
      "\nAnswer ONLY with JSON like {\"translation\":\"...\"} and nothing else.";
    try {
      const out = await aiComplete({ system, user: `Translate this company legal name to ${targetLang}: ${data.text}`, maxTokens: 200, tier: "fast", feature: "Translate", userId: (context as any).userId });
      let translation = "";
      try { translation = String(parseJsonLoose(out)?.translation ?? "").trim(); } catch { translation = out.replace(/^["'`\s]+|["'`\s]+$/g, ""); }
      if (!translation || translation.startsWith("{") || translation.includes("[object")) throw new Error("Translation service returned no result.");
      return { translation };
    } catch (e) {
      if (e instanceof AiError) throw new Error(e.message);
      throw e;
    }
  });
