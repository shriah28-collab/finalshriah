import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { aiComplete, aiFreeThenClaude, parseJsonLoose, AiError } from "@/lib/ai.server";

function wrap<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch((e) => { if (e instanceof AiError) throw new Error(e.message); throw e; });
}

/** Is Claude (the paid key) configured? */
export const aiStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({ claude: !!process.env.ANTHROPIC_API_KEY }));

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
    return { text, by: (process.env.ANTHROPIC_API_KEY ? "claude" : "free") as "claude" | "free" };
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

/** Understands a free-typed command the local rules could not (page to open, or an entry to add). */
export const aiInterpretCommand = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    text: z.string().min(1).max(400),
    pages: z.array(z.object({ id: z.string(), label: z.string() })).max(80),
    cashiers: z.array(z.string()).max(300),
    shops: z.array(z.string()).max(30),
    notes: z.array(z.string().max(300)).max(40).optional(),
  }).parse(i))
  .handler(({ data, context }) => wrap(async () => {
    const system =
      "You read short commands typed by the owner of a retail ERP (English, Bengali or Arabic, many typos). " +
      "Decide ONE action and answer ONLY JSON.\n" +
      '1) Open a page: {"action":"navigate","pageId":"<id from PAGES>"}\n' +
      '2) Add an entry: {"action":"entry","type":"expense|purchase|withdraw","amount":<number>,"cashier":"<exact name from CASHIERS>","note":"<text or empty>","date":"<YYYY-MM-DD or empty = today>"}\n' +
      '3) Anything else (a question about data): {"action":"none"}\n' +
      "Never invent a pageId or a cashier. If unsure use none.\n" +
      "PAGES: " + data.pages.map((p) => `${p.id}=${p.label}`).join("; ") + "\n" +
      "CASHIERS: " + data.cashiers.join(", ") + "\nSHOPS: " + data.shops.join(", ") +
      (data.notes?.length ? "\nOWNER NOTES (facts the owner asked you to remember): " + data.notes.join(" | ") : "");
    const r = await aiFreeThenClaude(
      { system, user: data.text, maxTokens: 200, tier: "fast", feature: "Ask AI command", userId: (context as any).userId },
      (t) => { try { const j = parseJsonLoose(t) as any; return ["navigate", "entry", "none"].includes(j?.action); } catch { return false; } },
    );
    return { result: parseJsonLoose(r.text) as any, by: r.by };
  }));
