import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Translates a supplier/company name between English and Arabic for the
 * Purchase Tax Management supplier form. Uses the Lovable AI gateway.
 * Throws a clear error when the service is unavailable so the UI can show
 * an appropriate message instead of a fake translation.
 */
export const translateSupplierName = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      text: z.string().min(1).max(300),
      target: z.enum(["ar", "en"]),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("Translation service is not configured.");

    const targetLang = data.target === "ar" ? "Arabic" : "English";
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content:
              "You translate company and supplier legal names between English and Arabic for Saudi business records. " +
              "Return STRICT JSON only: {\"translation\": string}. Keep brand names recognizable; transliterate when there is no established translation. No prose, no markdown.",
          },
          { role: "user", content: `Translate this company name to ${targetLang}: ${data.text}` },
        ],
        response_format: { type: "json_object" },
      }),
    });

    if (res.status === 429) throw new Error("Translation is busy right now. Try again shortly.");
    if (res.status === 402) throw new Error("Translation service credits are exhausted.");
    if (!res.ok) throw new Error(`Translation service is unavailable (${res.status}).`);

    const json = await res.json();
    const content: string = json?.choices?.[0]?.message?.content ?? "{}";
    let parsed: any = {};
    try {
      parsed = JSON.parse(content);
    } catch {
      const m = content.match(/\{[\s\S]*\}/);
      parsed = m ? JSON.parse(m[0]) : {};
    }
    const translation = String(parsed?.translation ?? "").trim();
    if (!translation) throw new Error("Translation service returned no result.");
    return { translation };
  });
