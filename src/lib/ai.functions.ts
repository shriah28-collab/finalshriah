import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { aiComplete, parseJsonLoose, AiError } from "@/lib/ai.server";

function wrap<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch((e) => { if (e instanceof AiError) throw new Error(e.message); throw e; });
}

/** Is Claude (the paid key) configured? */
export const aiStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({ claude: !!process.env.ANTHROPIC_API_KEY }));

/** Reads a receipt / invoice / delivery slip photo and returns form fields. */
export const aiReadReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ imageDataUrl: z.string().min(50).max(6_000_000) }).parse(i))
  .handler(({ data, context }) => wrap(async () => {
    const system =
      "You read photos of receipts, supplier invoices and delivery slips for a Saudi retail/wholesale business (text may be Arabic, English or Bengali). " +
      'Answer ONLY with JSON: {"amount": number|null, "date": "YYYY-MM-DD"|null, "party": string|null, "invoice_no": string|null, "vat": number|null, "description": string, "confidence": "high"|"medium"|"low"}. ' +
      "amount = final total paid including VAT, as a plain number. description = one short line in English of what was bought. Use null when unreadable; never guess.";
    const out = await aiComplete({
      system, user: "Read this document.", imageDataUrl: data.imageDataUrl,
      maxTokens: 400, tier: "smart", feature: "Receipt scan", userId: (context as any).userId,
    });
    return parseJsonLoose(out) as {
      amount: number | null; date: string | null; party: string | null; invoice_no: string | null;
      vat: number | null; description: string; confidence: string;
    };
  }));

/** Writes a short Bengali business analysis from numbers the app already computed. */
export const aiAnalyze = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    kind: z.enum(["monthly", "anomaly", "general"]),
    title: z.string().max(120),
    dataJson: z.string().max(40_000),
  }).parse(i))
  .handler(({ data, context }) => wrap(async () => {
    const focus = {
      monthly: "Summarise the month: what went well, what got worse, which shop/part needs attention, and 3 concrete actions.",
      anomaly: "Look only for unusual things: duplicates, sudden jumps, cash that does not add up, odd timing. List each with the reason. If nothing is unusual, say so.",
      general: "Explain the numbers simply and point out what matters most.",
    }[data.kind];
    const system =
      "You are the business analyst of ShRiAh Group (4 shops + 1 wholesale, Saudi Arabia, amounts in SAR). The owner is not technical. " +
      "Reply in simple, informal Bengali (use 'তুই' form is NOT needed; polite plain Bengali), short bullets, keep numbers in digits. " +
      "Use ONLY the numbers given; never invent figures. " + focus;
    const text = await aiComplete({
      system, user: `${data.title}\n\nDATA:\n${data.dataJson}`, maxTokens: 900, tier: "smart",
      feature: data.kind === "anomaly" ? "Anomaly check" : "AI analysis", userId: (context as any).userId,
    });
    return { text };
  }));

/** Short polite messages (customer due reminder, supplier note, etc.). */
export const aiDraftMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    purpose: z.string().min(3).max(400),
    language: z.enum(["ar", "en", "bn"]),
  }).parse(i))
  .handler(({ data, context }) => wrap(async () => {
    const lang = { ar: "Arabic", en: "English", bn: "Bengali" }[data.language];
    const text = await aiComplete({
      system: `You write short, polite WhatsApp messages for a Saudi business. Write in ${lang}. Max 3 sentences. No placeholders, no emojis overload. Output only the message.`,
      user: data.purpose, maxTokens: 300, tier: "fast", feature: "Message draft", userId: (context as any).userId,
    });
    return { text };
  }));

/** Product name in English + Arabic + Bengali. */
export const aiProductNames = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ name: z.string().min(1).max(200) }).parse(i))
  .handler(({ data, context }) => wrap(async () => {
    const out = await aiComplete({
      system: 'Translate a retail product name. Answer ONLY JSON: {"en":"","ar":"","bn":"","category":""}. Keep brand names transliterated, never literal. category = one short English word.',
      user: data.name, maxTokens: 200, tier: "fast", feature: "Product names", userId: (context as any).userId,
    });
    return parseJsonLoose(out) as { en: string; ar: string; bn: string; category: string };
  }));
