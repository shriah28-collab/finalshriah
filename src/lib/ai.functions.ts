import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { amount, checkInvoiceNo, validInvoiceDate, validVat } from "@/lib/invoice-checks";
import { aiComplete, aiFreeThenClaude, logAiNote, parseJsonLoose, AiError, workersAiBinding } from "@/lib/ai.server";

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

/**
 * Bulk import: reads a supplier invoice photo and returns EVERY product line on it
 * (name, qty, unit price), plus the seller + invoice date. Used by Price Compare →
 * "Import from Invoice". Never saves anything — the caller shows a review table.
 */
export type InvoiceItemLine = {
  name: string;
  qty: number | null;
  /** VAT-inclusive unit price — what the buyer actually pays per unit. */
  unit_price: number | null;
  /** The line's printed final amount (after discount + VAT) when the invoice shows one. */
  line_total?: number | null;
  /** Unit the line's price is for, as printed (CTN / PCS…): carton or piece; null = not printed. */
  unit?: "ctn" | "pc" | null;
  /** Pieces in one carton (Packing / Pack / Qty per carton column), when printed. */
  packing?: number | null;
  /** Supplier's item code / barcode printed on the line (not the line serial number). */
  code?: string | null;
};
export type InvoiceItemsResult = {
  company_text: string | null;
  company_key: string | null;
  vat_number: string | null;
  invoice_no: string | null;
  invoice_date: string | null;
  total_after_tax: number | null;
  items: InvoiceItemLine[];
  /** Seller details when the seller is not in the given company list. */
  seller: { short_name: string | null; name_en: string | null; name_ar: string | null; cr_number: string | null; city: string | null; district: string | null; street: string | null; building_number: string | null; postal_code: string | null; phone: string | null } | null;
  by: "claude" | "free";
  /** Set when this read used the company's saved invoice rules. */
  by_rule?: boolean;
  /** false when the lines still do not add up to the invoice total (UI warns). */
  totals_match?: boolean;
  /** Item-table column headers as printed (layout check against the taught sample). */
  columns?: string[];
};

/** Items array from a possibly cut-off answer: keep the complete lines only. */
/** Complete item objects from an answer that was cut off mid-way (max tokens reached). */
function salvageItems(t: string): any[] {
  const at = t.indexOf('"items"');
  if (at < 0) return [];
  const out: any[] = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = t.indexOf("[", at) + 1; i > 0 && i < t.length; i++) {
    const ch = t[i];
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; continue; }
    if (ch === "{") { if (depth === 0) start = i; depth++; }
    else if (ch === "}") { depth--; if (depth === 0 && start >= 0) { try { out.push(JSON.parse(t.slice(start, i + 1))); } catch { /* skip */ } start = -1; } }
    else if (ch === "]" && depth === 0) break;
  }
  return out;
}

function parseItems(t: string): any[] {
  let j: any;
  try { j = parseJsonLoose(t); } catch { j = { items: salvageItems(t) }; }
  const arr = Array.isArray(j?.items) ? j.items : null;
  if (!arr) return [];
  const out: any[] = [];
  for (const it of arr) {
    if (!it || typeof it !== "object") continue;
    const name = txt(it.name);
    if (!name || /^(total|sub-?total|vat|tax|discount|rounding|delivery|freight|payment|amount|cash|cheque|balance|advance|tender|net|gross)\b/i.test(name)) continue;
    out.push({ name, qty: num(it.qty), unit_price: num(it.unit_price) ?? num(it.unit_price_before_vat), line_total: num(it.line_total),
      unit: (() => { const u = String(it.unit ?? "").toLowerCase(); return /^(pc|pcs|piece|pieces|ea|each|unit|حبة|حبه)$/.test(u) ? "pc" as const : /^(ctn|carton|cartons|ctns|box|cs|case|كرتون)$/.test(u) ? "ctn" as const : null; })(),
      packing: (() => { const n = num(it.packing); return n && n >= 2 && n <= 500 ? Math.round(n) : null; })(),
      code: (() => { const c = txt(it.code); return c && c.replace(/\W/g, "").length >= 3 ? c.slice(0, 40) : null; })() });
  }
  return out;
}

export const aiScanInvoiceItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    image: z.string().startsWith("data:image/").max(8_000_000),
    companies: z.array(z.object({ k: z.string().max(200), n: z.string().max(200), a: z.string().max(200).optional(), v: z.string().max(40).optional() })).max(600),
    /** Per-company layout rules (owner-taught from a sample invoice). When the seller matches one of these k's, its rule wins over the generic PRICE RULES. */
    rules: z.array(z.object({ k: z.string().max(200), text: z.string().max(8000) })).max(200).optional(),
    /** Company picked by the user before the scan: only this company + its rule are used. */
    company: z.object({ k: z.string().max(200), n: z.string().max(200), a: z.string().max(200).optional(), v: z.string().max(40).optional(), rule: z.string().max(8000).optional() }).optional(),
    /** Owner's past corrections for this company (AI read → right value), learnt as examples. */
    examples: z.array(z.string().max(300)).max(15).optional(),
  }).parse(i))
  .handler(({ data: input, context }) => wrap(async () => {
    const picked = input.company;
    const data = picked
      ? { ...input, companies: [{ k: picked.k, n: picked.n, a: picked.a, v: picked.v }], rules: picked.rule ? [{ k: picked.k, text: picked.rule }] : [] }
      : input;
    const list = data.companies.map((c, i) => `${i}|${c.n}${c.a ? ` / ${c.a}` : ""}${c.v ? ` | VAT ${c.v}` : ""}`).join("\n");
    // Rules are keyed by company id; the AI only sees company index numbers, so label each rule with its index + name.
    const rulesBlock = (data.rules ?? []).map((r) => {
      const i = data.companies.findIndex((c) => c.k === r.k);
      return i < 0 ? "" : `Company ${i} (${data.companies[i].n}${data.companies[i].v ? `, VAT ${data.companies[i].v}` : ""}) → ${r.text}`;
    }).filter(Boolean).join("\n").slice(0, 20_000);
    const system =
      "You read a photo of a supplier tax invoice / memo from Saudi Arabia (Arabic and/or English, amounts in SAR). The layout varies per company — read what is there, never assume positions. " +
      'Answer ONLY JSON, no text around it:\n' +
      '{"company":"seller name as printed","company_index":<number from COMPANIES or null>,"vat_number":"seller VAT no. (15 digits) or null",' +
      '"invoice_no":"value next to Invoice No / رقم الفاتورة (never a salesman name, phone, customer or paper serial) or null","invoice_date":"YYYY-MM-DD or null","total_after_tax":<number or null>,' +
      '"columns":["item-table column headers exactly as printed, left to right, English if both languages"],' +
      '"items":[<one object per REAL product line: {"name":"line as printed","qty":<number or null>,"unit_price":<VAT-inclusive price PER UNIT, follow the PRICE RULES, or null>,"code":"the supplier item code or barcode printed on this line (Item Code / Barcode / رقم الصنف) — NOT the line serial number 1,2,3… — or null","line_total":<the line\'s final printed amount after discount and VAT (e.g. Total Amount / Net / الإجمالي column) or null if the invoice has no such column>,"unit":"the unit that unit_price is for: the UOM / Unit printed on this line (e.g. CTN, PCS, BOX); if you divided by the packing to get a price per piece, write PCS; or null","packing":<pieces in one carton from a Packing / Pack / Pcs per Ctn column; if there is no such column, take it from the name: in 18*500ML or 500ML*18 the pack is 18 (the number that is not a size); or null>}>],' +
      '"seller":<same seller object as in COMPANIES style, null when company_index is set>}\n' +
      "Rules: the seller is the company that ISSUED the invoice (NOT the buyer, the buyer is ShRiAh / the shop). " +
      "IGNORE HANDWRITING: shop staff write on invoices — tick marks (✓, /, V, U/, 7 before a name), crossed-out lines, circles, handwritten dates or numbers, PAID/مدفوع stamps and signatures are NOT part of the invoice. Never put them in a name, quantity, price or date; read only the printed text (e.g. a line printed 'PEPSI-LIGHT ULBA' with a pen tick before it is 'PEPSI-LIGHT ULBA'). " +
      "items: only product/merchandise lines with a name and a price — skip discount, VAT, totals, delivery/fee, payment and blank lines; one object per line, keep duplicates if a line really repeats. " +
      "PRICE RULES — unit_price must be the VAT-INCLUSIVE price PER UNIT, i.e. what the buyer really pays for one unit after discount and after VAT. Work it out:\n" +
      "1. PER UNIT: divide by the line quantity (qty). Example: a line \"3 CS\" with a line net amount 82.48 → unit_price = 82.48/3 = 27.49, NOT 82.48.\n" +
      "2. DISCOUNT: if the invoice has a per-line Discount/Disc column, deduct it from the price first: (unit price − unit discount) × qty = net before VAT.\n" +
      "3. VAT: if the line shows a per-line VAT column or the invoice says VAT 15% is charged, multiply by 1.15: (price after discount) × 1.15 = VAT-inclusive. Example: price 26.09, discount 6.54 → (26.09−6.54)×1.15 = 22.43.\n" +
      "4. NET column: when the invoice already prints a per-line NET/tax-inclusive amount, use it directly: unit_price = Net ÷ qty (round to 2 decimals).\n" +
      "5. If only a single pre-VAT price is printed with no discount and no net column: unit_price = price × 1.15.\n" +
      "6. If a line prints BOTH pre-VAT and VAT-inclusive values, use the VAT-inclusive one. Never add VAT on top of an amount that is already VAT-inclusive.\n" +
      "Always round unit_price to 2 decimals. " +
      "Dates: convert Hijri to Gregorian, use the invoice issue date. Numbers: plain digits (convert Arabic-Indic digits ٠١٢٣٤٥٦٧٨٩), no commas. " +
      "company_index: pick the COMPANIES line that is the same seller (English or Arabic name, or same VAT number); null if none clearly matches. " +
      "Never guess: null for anything you cannot read. Keep it compact — no explanations.\n" +
      (rulesBlock ? "COMPANY RULES (owner-taught; numbers match the COMPANIES list; when the seller is one of these companies its rule takes priority over the generic PRICE RULES):\n" + rulesBlock + "\n" : "") +
      (input.examples?.length ? "PAST CORRECTIONS by the owner on this company's invoices — avoid repeating these mistakes:\n" + input.examples.join("\n") + "\n" : "") +
      "COMPANIES:\n" + (list || "(none)");
    const req = { system, user: "Read the invoice and list every product line.", imageDataUrl: data.image, maxTokens: 8000, feature: "Invoice bulk scan", userId: (context as any).userId };
    const complete = (t: string): boolean => {
      let j: any;
      try { j = parseJsonLoose(t); } catch { return false; }
      const items = parseItems(t);
      const hasSeller = coIndex(j?.company_index, data.companies.length) !== null || digits(j?.vat_number).length === 15 || !!txt(j?.company);
      const withTotal = items.filter((it) => it.line_total != null && it.unit_price != null);
      const consistent = withTotal.filter((it) => Math.abs((it.unit_price ?? 0) * (it.qty ?? 1) - (it.line_total ?? 0)) <= Math.max(0.05, (it.line_total ?? 0) * 0.02)).length;
      const linesOk = withTotal.length < 2 || consistent / withTotal.length >= 0.8;
      return items.length > 0 && linesOk && (num(j?.total_after_tax) !== null || items.every((it) => it.unit_price !== null)) && hasSeller;
    };
    let text: string | null = null;
    let by: "free" | "claude" = "free";
    let reason = "";
    try {
      const t = await Promise.race([
        aiComplete({ ...req, provider: "free" }),
        new Promise<never>((_, bad) => setTimeout(() => bad(new Error("timeout 12s")), 12000)),
      ]);
      if (complete(t)) text = t; else reason = "incomplete answer";
    } catch (e: any) { reason = String(e?.message ?? e).slice(0, 120); }
    if (text === null) {
      await logAiNote(req, "@cf/meta/llama-4-scout-17b-16e-instruct", `free not used: ${reason}`);
      if (!process.env.ANTHROPIC_API_KEY) throw new Error("Could not read this invoice. Take a clearer photo.");
      text = await aiComplete({ ...req, provider: "claude", tier: "fast" });
      by = "claude";
    }
    let j: any;
    try { j = parseJsonLoose(text); } catch { j = { items: parseItems(text) }; }  // cut-off answer: keep the readable lines
    const vat = validVat(j?.vat_number) ?? "";
    let key: string | null = null;
    if (vat) key = data.companies.find((c) => digits(c.v) === vat)?.k ?? null;
    const idx = coIndex(j?.company_index, data.companies.length);
    if (!key && idx !== null) { const c = data.companies[idx]; if (!(vat.length === 15 && digits(c.v).length === 15 && digits(c.v) !== vat)) key = c.k; }
    if (picked) key = picked.k;
    let items = parseItems(text);
    if (!items.length) throw new Error("No product lines could be read from this invoice. Try a clearer photo, straight and in good light.");

    // Total cross-check: the lines must add up to the invoice total (within 5%).
    // If not, ask for ONE corrected reading — the AI often mis-reads a discount or
    // VAT column; the total is the cheapest proof of that.
    const total = num(j?.total_after_tax);
    const lineSum = () => items.reduce((s, it) => s + (it.unit_price ?? 0) * (it.qty ?? 1), 0);
    const drift = total ? Math.abs(lineSum() - total) / total : 0;
    let totalsOk = total == null ? true : drift <= 0.05;
    if (!totalsOk) {
      const hint = `Your previous lines summed to ${lineSum().toFixed(2)} but the invoice total is ${total!.toFixed(2)} — at most one reading is wrong (a discount, VAT or quantity). Re-read carefully and return the CORRECTED JSON.`;
      try {
        const t2 = await aiComplete({ ...req, user: `Read the invoice again. ${hint}`, provider: process.env.ANTHROPIC_API_KEY ? "claude" : "free", tier: "fast" });
        const j2: any = (() => { try { return parseJsonLoose(t2); } catch { return {}; } })();
        const items2 = parseItems(t2);
        if (items2.length && Math.abs(items2.reduce((s, it) => s + (it.unit_price ?? 0) * (it.qty ?? 1), 0) - total!) / total! <= 0.05) {
          items = items2;
          totalsOk = true;
          if (j2?.invoice_date) j.invoice_date = j2.invoice_date;
        }
      } catch { /* keep the first reading; the UI shows the mismatch */ }
      if (!totalsOk) await logAiNote(req, "@cf/meta/llama-4-scout-17b-16e-instruct", `totals mismatch: lines ${lineSum().toFixed(2)} vs total ${total!.toFixed(2)} (drift ${(drift * 100).toFixed(0)}%)`);
    }
    const res: InvoiceItemsResult = {
      company_text: txt(j?.company),
      company_key: key,
      vat_number: vat || null,
      invoice_no: txt(j?.invoice_no),
      invoice_date: validInvoiceDate(txt(j?.invoice_date)),
      total_after_tax: num(j?.total_after_tax),
      items,
      seller: !key && j?.seller && typeof j.seller === "object" ? (() => {
        const x = j.seller;
        const pc = digits(x.postal_code);
        return { short_name: txt(x.short_name), name_en: txt(x.name_en), name_ar: txt(x.name_ar), cr_number: digits(x.cr_number) || null, city: txt(x.city), district: txt(x.district), street: txt(x.street), building_number: digits(x.building_number) || null, postal_code: pc.length === 5 ? pc : null, phone: txt(x.phone) };
      })() : null,
      by,
      by_rule: !!(key && data.rules?.some((r) => r.k === key)),
      columns: Array.isArray(j?.columns) ? j.columns.map((c: any) => txt(c)).filter(Boolean).slice(0, 20) as string[] : [],
      totals_match: total ? Math.abs(items.reduce((s, it) => s + (it.unit_price ?? 0) * (it.qty ?? 1), 0) - total) / total <= 0.05 : true,
    };
    return res;
  }));

/**
 * Teaches a per-company invoice layout: given a sample invoice photo, produces a
 * short plain-English instruction sheet (which columns exist, how discount/VAT
 * interact, which value is the final per-unit price, where date/invoice no. sit).
 * The owner reviews/edits it, then it is saved and applied to every later scan
 * of that company's invoices.
 */
export type InvoiceRuleDraft = {
  text: string;
  fingerprint: { vat_number: string | null; seller_name: string | null; columns: string[] };
  by: "claude" | "free";
};
export const aiDraftInvoiceRules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    image: z.string().startsWith("data:image/").max(8_000_000),
    company: z.string().min(1).max(200),
  }).parse(i))
  .handler(({ data, context }) => wrap(async (): Promise<InvoiceRuleDraft> => {
    const system =
      "You study ONE supplier's tax-invoice sample and write an instruction sheet for a price-scanning bot. The shop owner reads and edits it, so WRITE THE SHEET IN SIMPLE BENGALI (বাংলা). " +
      "Keep column names, labels and units EXACTLY as printed (English/Arabic, e.g. 'U.Price', 'الإجمالي', 'CTN') inside the Bengali text. Use plain digits. Max 300 words, short numbered lines, no markdown.\n" +
      "Cover:\n" +
      "১. বিক্রেতা: printed company name and VAT number (15 digits).\n" +
      "২. কলাম: item-table columns left to right, one short Bengali phrase each (e.g. 'U.Price = VAT ছাড়া প্রতি ইউনিটের দাম').\n" +
      "৩. একক: is the price per carton (CTN), piece (PCS), tin etc. — say which column shows it.\n" +
      "৪. দামের হিসাব: exact arithmetic for the VAT-inclusive price per ONE unit the buyer pays, with ONE worked example from this sample (show the numbers). Say whether the line total already includes VAT and discount.\n" +
      "৫. কোথায় পাবে: invoice date label + format, invoice number label, grand-total label (Arabic text as printed).\n" +
      "৬. সতর্কতা: anything in this layout a bot could misread (stamps over numbers, multi-page, discount block at bottom, handwritten marks to ignore, etc.).\n" +
      "Never invent columns; say 'এই স্যাম্পলে নেই' when not visible. Do not copy full product names.\n" +
      'Answer ONLY JSON: {"rules":"<the Bengali sheet, lines separated by \\n>","seller_name":"as printed or null","vat_number":"15 digits or null","columns":["column headers exactly as printed, left to right"]}\n' +
      `The shop calls this seller "${data.company}".`;
    const req = { system, user: "Draft the instruction sheet for this invoice layout.", imageDataUrl: data.image, maxTokens: 7000, feature: "Invoice rules draft", userId: (context as any).userId };
    const by = (process.env.ANTHROPIC_API_KEY ? "claude" : "free") as "claude" | "free";
    const out = await aiComplete({ ...req, provider: by, tier: "smart" });
    let j: any = null;
    try { j = parseJsonLoose(out); } catch { /* plain text answer */ }
    // Bengali is token-heavy: if the JSON was cut off, still keep the rules text (never the raw JSON).
    let rulesText: string | null = typeof j?.rules === "string" && j.rules.trim() ? j.rules : null; // not txt(): that cuts at 200 chars
    if (!rulesText) {
      const m = out.match(/"rules"\s*:\s*"([\s\S]*?)(?:"\s*,\s*"(?:seller_name|vat_number|columns)"|"\s*}\s*$|$)/);
      rulesText = m ? m[1] : out;
    }
    const text = rulesText.replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/^\s*\{?\s*"rules"\s*:\s*"/, "").trim().slice(0, 8000);
    return {
      text,
      fingerprint: {
        vat_number: validVat(j?.vat_number) ?? null,
        seller_name: txt(j?.seller_name),
        columns: Array.isArray(j?.columns) ? j.columns.map((c: any) => txt(c)).filter(Boolean).slice(0, 20) : [],
      },
      by,
    };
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

export type MemoScanResult = {
  company_text: string | null;
  company_key: string | null;
  vat_number: string | null;
  invoice_no: string | null;
  invoice_date: string | null;
  total_before_tax: number | null;
  vat_amount: number | null;
  total_after_tax: number | null;
  item: { name: string; qty: number | null; unit_price_before_vat: number | null; unit_price_after_vat: number | null } | null;
  /** Only when the seller is not in the company list: details to start a new company with. */
  seller: { short_name: string | null; name_en: string | null; name_ar: string | null; cr_number: string | null; city: string | null; district: string | null; street: string | null; building_number: string | null; postal_code: string | null; phone: string | null } | null;
  by: "claude" | "free";
  /** Fields that came from the invoice's ZATCA QR code (exact), filled in on the phone. */
  from_qr?: string[];
};

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
};
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const coIndex = (v: unknown, len: number): number | null => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n < len ? n : null;
};
/** Reads the JSON answer; if it was cut off, pulls out the simple fields that are complete. */
function parseScan(t: string): any {
  try { return parseJsonLoose(t); } catch { /* cut-off answer */ }
  const o: any = {};
  for (const k of ["company", "vat_number", "invoice_no", "invoice_date"]) { const m = t.match(new RegExp(`"${k}"\\s*:\\s*"([^"]*)"`)); if (m) o[k] = m[1]; }
  for (const k of ["company_index", "total_before_tax", "vat_amount", "total_after_tax"]) { const m = t.match(new RegExp(`"${k}"\\s*:\\s*(-?[\\d.]+)`)); if (m) o[k] = Number(m[1]); }
  if (!Object.keys(o).length) throw new Error("AI returned an unreadable answer.");
  return o;
}
const txt = (v: unknown) => { const s = String(v ?? "").trim(); return s && s.toLowerCase() !== "null" ? s.slice(0, 200) : null; };

/** Reads a company memo / tax invoice photo and returns the fields to fill a form. Never saves anything. */
export const aiScanMemo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    image: z.string().startsWith("data:image/").max(8_000_000),
    product: z.string().max(200).optional(),
    /** "invoice_no": the ZATCA QR already gave the rest — read only the invoice number (faster, cheaper). */
    mode: z.enum(["full", "invoice_no"]).optional(),
    /** What the phone's QR search did — logged to find QR problems. */
    qr_note: z.string().max(400).optional(),
    /** VAT no. already read from the QR — the invoice number can never be this. */
    qr_vat: z.string().max(40).optional(),
    companies: z.array(z.object({ k: z.string().max(200), n: z.string().max(200), a: z.string().max(200).optional(), v: z.string().max(40).optional() })).max(600),
  }).parse(i))
  .handler(({ data, context }) => wrap(async () => {
    if (data.qr_note) await logAiNote({ system: "", user: "", feature: "QR search", userId: (context as any).userId } as any, "phone", `qr: ${data.qr_note}`);
    if (data.mode === "invoice_no") {
      const avoid = [data.qr_vat ?? ""];
      const req = { system:
        'You read a photo of a Saudi supplier tax invoice (Arabic and/or English). Your ONLY job: find the TAX INVOICE NUMBER.\n' +
        'STRICT RULES:\n' +
        '1. It is the value printed right next to (or under) a label that means invoice number: "Invoice No", "Invoice Number", "Tax Invoice No", "Inv No", "Inv #", "Bill No", "رقم الفاتورة", "فاتورة رقم", "رقم الفاتورة الضريبية". Usually in the header, near the invoice date.\n' +
        '2. NEVER return: a phone/mobile/fax number (05xxxxxxxx, 9665…, 01…), a VAT number (15 digits starting and ending with 3), a CR / commercial register number, a customer / account / client number, an order / PO / delivery number, a salesman / sales rep / cashier name or code (مندوب، بائع، كاشير), the red pre-printed paper serial with no invoice label, a page number, a date, a time or an amount.\n' +
        '3. Copy it exactly as printed (letters, dashes, slashes kept), without the # sign. Convert Arabic-Indic digits to 0-9.\n' +
        '4. In "label" copy the exact label text printed next to the number you chose.\n' +
        '5. If you are not sure, or no such label is printed, answer null. A wrong number is worse than null.\n' +
        'Answer ONLY JSON: {"label":"printed label" or null,"invoice_no":"..." or null}',
        user: "Read only the tax invoice number.", imageDataUrl: data.image, maxTokens: 300, feature: "Invoice scan (QR)", userId: (context as any).userId };
      const pick = (t: string) => { const j: any = parseScan(t); return checkInvoiceNo(j?.invoice_no, j?.label, avoid); };
      let no: string | null = null, by: "free" | "claude" = "free", reason = "";
      try {
        const t = await Promise.race([aiComplete({ ...req, provider: "free" }), new Promise<never>((_, bad) => setTimeout(() => bad(new Error("timeout 9s")), 9000))]);
        const c = pick(t); no = c.no; if (!no) reason = c.why ?? "missing invoice_no";
      } catch (e: any) { reason = String(e?.message ?? e).slice(0, 120); }
      if (!no && process.env.ANTHROPIC_API_KEY) {
        await logAiNote(req, "@cf/meta/llama-4-scout-17b-16e-instruct", `free not used: ${reason}`);
        by = "claude";
        try {
          const c = pick(await aiComplete({ ...req, provider: "claude", tier: "fast" }));
          no = c.no;
          if (!no) await logAiNote(req, "claude-haiku", `invoice no. rejected: ${c.why}`);
        } catch { /* QR fields are still useful */ }
      }
      const empty: MemoScanResult = { company_text: null, company_key: null, vat_number: null, invoice_no: no, invoice_date: null, total_before_tax: null, vat_amount: null, total_after_tax: null, item: null, seller: null, by };
      return empty;
    }
    const list = data.companies.map((c, i) => `${i}|${c.n}${c.a ? ` / ${c.a}` : ""}${c.v ? ` | VAT ${c.v}` : ""}`).join("\n");
    const system =
      "You read a photo of a supplier memo / tax invoice from Saudi Arabia (Arabic and/or English, SAR). Answer ONLY JSON, no text around it:\n" +
      '{"company":"seller name as printed","company_index":<number from COMPANIES or null>,"vat_number":"seller VAT no. (15 digits) or null",' +
      '"invoice_no_label":"exact label printed next to the invoice number (e.g. Invoice No / رقم الفاتورة) or null","invoice_no":"value next to that label — never a phone/mobile, VAT, CR, customer, order, salesman/cashier code or the pre-printed paper serial; null if not sure","invoice_date":"YYYY-MM-DD or null","total_before_tax":<number or null>,"vat_amount":<number or null>,"total_after_tax":<number or null>,' +
      '"item":{"name":"line as printed","qty":<number or null>,"unit_price_before_vat":<number or null>,"unit_price_after_vat":<number or null>} or null,' +
      '"seller":{"short_name":"1-2 word brand","name_en":"English legal name","name_ar":"Arabic legal name","cr_number":"CR no.","city":"","district":"","street":"","building_number":"","postal_code":"5 digits","phone":""} or null}\n' +
      "Rules: the seller is the company that issued the memo, NOT the buyer (the buyer is ShRiAh / the shop). " +
      "company_index: pick the COMPANIES line that is the same seller (English or Arabic name, or same VAT number); null if none is clearly the same. " +
      "Dates: convert Hijri to Gregorian; use the invoice issue date. Numbers: plain digits (convert Arabic-Indic digits), no commas. " +
      "item: only when PRODUCT is given — the memo line for that product; null if it is not on the memo. " +
      "seller: ONLY when company_index is null, the seller details printed on the memo (null for any you cannot read); when company_index is set, seller is null. " +
      "Keep the answer short: one JSON object, no lists, no extra keys, no explanations. Never guess: use null for anything you cannot read.\nCOMPANIES:\n" + (list || "(none)");
    const user = data.product ? `PRODUCT: ${data.product}` : "PRODUCT: (none)";
    // Free AI first (max 9 s); its answer is used only if it found the invoice number, a total and the seller.
    // Otherwise Claude Haiku (fast) reads it. The reason is logged so the free step can be improved later.
    const why = (t: string): string | null => {
      let x: any;
      try { x = parseScan(t); } catch { return "bad JSON"; }
      const miss: string[] = [];
      const inv = checkInvoiceNo(x?.invoice_no, x?.invoice_no_label, [x?.vat_number, x?.seller?.cr_number]);
      if (!inv.no) miss.push(inv.why === "missing invoice_no" ? "invoice_no" : `invoice_no (${inv.why})`);
      if (!(num(x?.total_after_tax) || num(x?.total_before_tax))) miss.push("total");
      if (!(coIndex(x?.company_index, data.companies.length) !== null || digits(x?.vat_number).length === 15 || txt(x?.company))) miss.push("seller");
      return miss.length ? `missing ${miss.join(", ")}` : null;
    };
    const req = { system, user, imageDataUrl: data.image, maxTokens: 1500, feature: "Invoice scan", userId: (context as any).userId };
    let text: string | null = null;
    let by: "free" | "claude" = "free";
    let reason: string;
    try {
      const t = await Promise.race([
        aiComplete({ ...req, provider: "free" }),
        new Promise<never>((_, bad) => setTimeout(() => bad(new Error("timeout 9s")), 9000)),
      ]);
      const w = why(t);
      if (!w) text = t; else reason = w;
    } catch (e: any) { reason = String(e?.message ?? e).slice(0, 120); }
    if (text === null) {
      await logAiNote(req, "@cf/meta/llama-4-scout-17b-16e-instruct", `free not used: ${reason!}`);
      if (!process.env.ANTHROPIC_API_KEY) throw new Error("Could not read this invoice. Take a clearer photo.");
      text = await aiComplete({ ...req, provider: "claude", tier: "fast" });
      by = "claude";
    }
    const r = { text };
    const j = parseScan(r.text) as any;
    const vat = validVat(j?.vat_number) ?? "";
    let key: string | null = null;
    if (vat) key = data.companies.find((c) => digits(c.v) === vat)?.k ?? null;
    const idx = coIndex(j?.company_index, data.companies.length);
    // Name match is used only if the VAT number on the invoice does not belong to a different company.
    if (!key && idx !== null) { const c = data.companies[idx]; if (!(vat.length === 15 && digits(c.v).length === 15 && digits(c.v) !== vat)) key = c.k; }
    const date = txt(j?.invoice_date);
    const it = j?.item && typeof j.item === "object" ? j.item : null;
    const res: MemoScanResult = {
      company_text: txt(j?.company),
      company_key: key,
      vat_number: vat || null,
      invoice_no: checkInvoiceNo(j?.invoice_no, j?.invoice_no_label, [j?.vat_number, j?.seller?.cr_number]).no,
      invoice_date: validInvoiceDate(date),
      total_before_tax: num(j?.total_before_tax),
      vat_amount: amount(j?.vat_amount),
      total_after_tax: num(j?.total_after_tax),
      seller: !key && j?.seller && typeof j.seller === "object" ? (() => {
        const x = j.seller;
        const pc = digits(x.postal_code);
        return { short_name: txt(x.short_name), name_en: txt(x.name_en), name_ar: txt(x.name_ar), cr_number: digits(x.cr_number) || null, city: txt(x.city), district: txt(x.district), street: txt(x.street), building_number: digits(x.building_number) || null, postal_code: pc.length === 5 ? pc : null, phone: txt(x.phone) };
      })() : null,
      item: it && txt(it.name) ? { name: txt(it.name)!, qty: num(it.qty), unit_price_before_vat: num(it.unit_price_before_vat), unit_price_after_vat: num(it.unit_price_after_vat) } : null,
      by,
    };
    return res;
  }));

/** Pick OUR product (by list number, so the AI can't invent names) from what was heard. */
async function matchVoice(heard: string[], names: string[], examples: { heard: string; name: string }[], userId: string): Promise<string | null> {
  if (!names.length || !heard.length) return null;
  try {
    const ex = examples.slice(0, 40).map((e) => `"${e.heard}" → ${e.name}`).join("\n");
    const r = await aiComplete({
      provider: "free",
      system:
        "Shop workers in Saudi Arabia (mostly Bangladeshi) say product names out loud in a MIX of Bengali, Arabic, Hindi and English, " +
        "often mispronounced or with only part of the name (e.g. only the brand's second word). Words can be translated (kola = banana in Bengali, halib = milk in Arabic). " +
        "Speech-to-text gave one or more GUESSES of what was said (any script, often wrong). Choose the product from the numbered LIST whose name SOUNDS most like it (compare spelling/sound of every word, e.g. 'cooker' ≈ 'CROCKER') or means it. " +
        "Think about sound AND meaning in all these languages. Only use numbers from the LIST; if nothing is close use -1. " +
        'Answer ONLY JSON: {"pick": <number>}',
      user: `${ex ? `PAST CORRECT MATCHES:\n${ex}\n\n` : ""}GUESSES: ${heard.map((h) => `"${h}"`).join(" | ")}\nLIST:\n${names.map((n, i) => `${i}. ${n}`).join("\n")}`,
      maxTokens: 30, feature: "Voice search", userId,
    } as any);
    const j: any = parseJsonLoose(r);
    const k = Number(j?.pick);
    return Number.isInteger(k) && k >= 0 && k < names.length ? names[k] : null;
  } catch { return null; }
}

const voiceNames = z.array(z.string().max(160)).max(800).optional();
const voiceExamples = z.array(z.object({ heard: z.string().max(200), name: z.string().max(160) })).max(60).optional();

/** Voice search in the browser: short recording → Whisper (free) → matched to our products. */
export const aiTranscribe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ audio: z.string().min(100).max(3_000_000), names: voiceNames, examples: voiceExamples }).parse(i))
  .handler(({ data, context }) => wrap(async () => {
    const ai = await workersAiBinding();
    if (!ai) throw new AiError("Voice search is not available right now.");
    const model = "@cf/openai/whisper-large-v3-turbo";
    const userId = (context as any).userId;
    const names = (data.names ?? []).slice(0, 800);
    const brands = [...new Set(names.map((n) => n.split(/[\s*(]+/)[0]).filter((w) => w && /[A-Za-z]{3,}/.test(w)))].slice(0, 80).join(", ");
    let heard = "";
    try {
      const out: any = await ai.run(model, { audio: data.audio, language: "en", initial_prompt: `Supermarket product names: ${brands}.` });
      heard = String(out?.text ?? out?.result?.text ?? "").replace(/[.!?。]+$/g, "").trim();
    } catch (e: any) {
      await logAiNote({ system: "", user: "", feature: "Voice search", userId } as any, model, `error: ${String(e?.message ?? e).slice(0, 160)}`);
      throw new AiError("Could not understand the voice. Try again.");
    }
    if (!heard) return { text: "", heard };
    const text = (await matchVoice([heard], names, data.examples ?? [], userId)) ?? heard;
    await logAiNote({ system: "", user: "", feature: "Voice search", userId } as any, model, `heard: ${heard.slice(0, 60)} → ${text.slice(0, 60)}`);
    return { text, heard };
  }));

/** Voice search in the app: the phone's own Google recogniser gave guesses → matched to our products. */
export const aiMatchVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ heard: z.array(z.string().max(200)).min(1).max(5), names: voiceNames, examples: voiceExamples }).parse(i))
  .handler(({ data, context }) => wrap(async () => {
    const userId = (context as any).userId;
    const text = (await matchVoice(data.heard, data.names ?? [], data.examples ?? [], userId)) ?? data.heard[0];
    await logAiNote({ system: "", user: "", feature: "Voice search", userId } as any, "phone-speech", `heard: ${data.heard.join(" | ").slice(0, 80)} → ${text.slice(0, 60)}`);
    return { text, heard: data.heard[0] };
  }));

/** Price Compare photo search: what product is in this photo? Free vision model first, then Claude Haiku. */
export const aiIdentifyProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ image: z.string().startsWith("data:image/").max(4_000_000) }).parse(i))
  .handler(({ data, context }) => wrap(async () => {
    const req = {
      system:
        "You look at a photo of a grocery / supermarket product (Saudi Arabia). Read the package. " +
        'Answer ONLY JSON: {"brand":"brand in English or null","name":"short product name in English as printed, e.g. Banana Milk","size":"size as printed e.g. 125ml, 1.5L, 400g or null","barcode":"digits if a barcode number is clearly readable, else null"}',
      user: "What product is this?",
      imageDataUrl: data.image, maxTokens: 200, feature: "Photo search", userId: (context as any).userId,
    };
    const ok = (t: string) => { const j: any = parseJsonLoose(t); return !!(j && (j.name || j.brand)); };
    const r = await aiFreeThenClaude(req as any, ok);
    const j: any = parseJsonLoose(r.text) ?? {};
    const clean = (v: any) => (typeof v === "string" && v.trim() && v.trim().toLowerCase() !== "null" ? v.trim().slice(0, 80) : null);
    return { brand: clean(j.brand), name: clean(j.name), size: clean(j.size), barcode: clean(j.barcode)?.replace(/\D/g, "") || null, by: r.by };
  }));
