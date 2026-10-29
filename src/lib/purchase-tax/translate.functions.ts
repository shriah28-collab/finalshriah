import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Translates a supplier/company name between English and Arabic for the
 * Purchase Tax Management supplier form. Uses the Lovable AI gateway
 * (Responses API, default chat model). Throws a clear error when the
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
  .handler(async ({ data }) => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("Translation service is not configured.");

    const targetLang = data.target === "ar" ? "Arabic" : "English";
    const res = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "fetch" },
      body: JSON.stringify({
        model: "openai/gpt-6-astra",
        input: [
          {
            role: "system",
            content:
              "You translate company and supplier legal names between English and Arabic for Saudi business records. " +
              "Rules: use the established official name of well-known Saudi/Gulf brands when it exists (e.g. 'Almarai Company' <-> 'شركة المراعي'). " +
              "Never translate a brand name into its literal meaning; transliterate proper nouns naturally with correct spelling. " +
              "Translate legal/business terms correctly (Company=شركة, Establishment=مؤسسة, Trading=للتجارة/التجارية, LLC/Limited=ذات مسؤولية محدودة) and keep their position natural for the target language. " +
              "Handle mixed Arabic/English input. Never add words, legal suffixes or information that are not in the original. " +
              "Return only the translated name.",
          },
          { role: "user", content: `Translate this company legal name to ${targetLang}: ${data.text}` },
        ],
        stream: true,
        store: false,
        reasoning: { effort: "low", summary: "auto" },
        include: ["reasoning.encrypted_content"],
        text: {
          format: {
            type: "json_schema",
            name: "translation",
            strict: true,
            schema: {
              type: "object",
              properties: { translation: { type: "string" } },
              required: ["translation"],
              additionalProperties: false,
            },
          },
        },
      }),
    });

    if (res.status === 429) throw new Error("Translation is busy right now. Try again shortly.");
    if (res.status === 402) throw new Error("Translation service credits are exhausted.");
    if (!res.ok || !res.body) throw new Error(`Translation service is unavailable (${res.status}).`);

    // Consume the SSE stream and accumulate the output text.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let out = "";
    let streamError: string | null = null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const events = buf.split("\n\n");
      buf = events.pop() ?? "";
      for (const ev of events) {
        const line = ev.split("\n").find((l) => l.startsWith("data:"));
        if (!line) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const j = JSON.parse(payload);
          if (j.type === "response.output_text.delta" && typeof j.delta === "string") out += j.delta;
          else if (j.type === "response.failed" || j.type === "error") streamError = j.error?.message ?? j.message ?? "Translation failed.";
        } catch { /* ignore partial chunks */ }
      }
    }
    if (streamError) throw new Error(streamError);

    let parsed: any = {};
    try {
      parsed = JSON.parse(out);
    } catch {
      const m = out.match(/\{[\s\S]*\}/);
      parsed = m ? JSON.parse(m[0]) : {};
    }
    const translation = String(parsed?.translation ?? "").trim();
    if (!translation) throw new Error("Translation service returned no result.");
    return { translation };
  });
