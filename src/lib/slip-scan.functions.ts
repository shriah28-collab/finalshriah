import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { aiComplete, parseJsonLoose, AiError } from "@/lib/ai.server";

const SYSTEM_PROMPT = `Fast OCR for Saudi ATM / POS-Mada slips. Extract ONLY these 4 fields:
- amount (INTEGER SAR — floor any decimals. e.g. 575.25 → 575). Main WITHDRAWAL or PURCHASE amount.
- bank_name (e.g. Alinma, Al Rajhi, SNB, Riyad, SAB) OR merchant_name for POS
- date (YYYY-MM-DD)
- time (HH:MM 24h)

IGNORE: approval codes, RRN, card numbers, reference numbers, available balance, terminal id, batch number, decorative text.

Convert Arabic-Indic digits (٠-٩) to ASCII. Amount must be a plain integer (no commas, no decimals, no SAR). Use null when not visible. Never invent.

Reply STRICT JSON:
{"slip_type":"atm"|"pos"|"unknown","amount":number|null,"date":string|null,"time":string|null,"bank_name":string|null,"merchant_name":string|null,"confidence":"low"|"medium"|"high"}`;

export const scanSlip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      imageDataUrl: z.string().min(20).max(8_000_000),
      mimeType: z.string().default("image/jpeg"),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    try {
      const out = await aiComplete({ system: SYSTEM_PROMPT, user: "Extract slip info. Reply with JSON only.", imageDataUrl: data.imageDataUrl, maxTokens: 400, tier: "fast" });
      try { return parseJsonLoose(out); } catch { return { slip_type: "unknown", confidence: "low", raw_text: out }; }
    } catch (e: any) {
      const reason = e instanceof AiError
        ? (e.code === "NOT_CONFIGURED" || e.code === "IMAGE_UNSUPPORTED" ? "OCR_NOT_CONFIGURED" : e.code === "CREDITS" ? "OCR_CREDITS_EXHAUSTED" : e.code === "RATE_LIMITED" ? "OCR_RATE_LIMITED" : "OCR_SERVICE_UNAVAILABLE")
        : "OCR_FETCH_FAILED";
      return { fallback: true, reason, slip_type: "unknown", confidence: "low" };
    }
  });
