// AI search tags for Price Compare: normalising, cleaning and the prompt. Pure functions (tested).

/** Below this many good tags the product is flagged for review instead of being filled with weak tags. */
export const MIN_GOOD_TAGS = 40;
export const MAX_TAGS = 130;

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const BENGALI_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Lower-case search key: Arabic harakat/tatweel removed, Arabic/Bangla digits → 0-9, punctuation → space. */
export function tagKey(s: string): string {
  let t = s.normalize("NFKC").replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "").replace(/\u0640/g, "");
  t = t.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
  t = t.replace(/[০-৯]/g, (d) => String(BENGALI_DIGITS.indexOf(d)));
  return t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}.]+/gu, " ").replace(/\s+/g, " ").trim();
}

export function tagLang(s: string): "ar" | "bn" | "latin" {
  if (/[\u0600-\u06FF]/.test(s)) return "ar";
  if (/[\u0980-\u09FF]/.test(s)) return "bn";
  return "latin";
}

export type ProductForTags = { name: string; brand?: string | null; unit?: string | null; barcode?: string | null };
export type CleanTag = { tag: string; key: string; lang: "ar" | "bn" | "latin" };

/**
 * Keeps only usable tags: drops empty / very long / duplicate (normalised) ones, one-letter words,
 * and long digit codes that are not this product's own barcode (the AI must never invent barcodes).
 */
export function cleanTags(raw: unknown[], p: ProductForTags): CleanTag[] {
  const seen = new Set<string>();
  const out: CleanTag[] = [];
  const barcode = (p.barcode ?? "").replace(/\D/g, "");
  for (const x of raw) {
    if (typeof x !== "string") continue;
    const tag = x.replace(/\s+/g, " ").trim();
    if (!tag || tag.length > 60) continue;
    const key = tagKey(tag);
    if (!key || key.length < 2 || seen.has(key)) continue;
    // a long pure-digit code must be this product's own barcode
    const digitsOnly = key.replace(/\s/g, "");
    if (/^\d{6,}$/.test(digitsOnly) && digitsOnly !== barcode) continue;
    seen.add(key);
    out.push({ tag, key, lang: tagLang(tag) });
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** Pulls the tags array out of an AI answer (plain JSON or fenced/cut-off text). */
export function parseTagList(text: string): unknown[] {
  const m = text.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m ? m[0] : text);
    return Array.isArray(j?.tags) ? j.tags : [];
  } catch {
    // cut-off answer: keep the complete strings we can find
    return [...text.matchAll(/"((?:[^"\\]|\\.){1,120})"/g)].map((x) => x[1]).filter((s) => s !== "tags");
  }
}

export const TAG_SYSTEM_PROMPT = [
  "You create search aliases for a shop's product list. Answer ONLY JSON: {\"tags\":[\"...\"]}.",
  `Give ${MIN_GOOD_TAGS}–${MAX_TAGS} DIFFERENT short search phrases (1–4 words) a shop worker might type or say for this product.`,
  "Cover: English; Arabic script; Bangla script; Banglish (Bangla written in Latin letters); Arabic transliteration; common",
  "pronunciation and voice-recognition mistakes; common spelling mistakes; Saudi market names; words Bangladeshi shop workers use.",
  "Include brand, product type, flavour, size and quantity in several forms (e.g. 125ml, 125 ml, ١٢٥ مل, 125 ملي).",
  "Treat 1L = 1000ml and 1kg = 1000g as the same size, but never mix different sizes or flavours.",
  "Rules: use ONLY facts given in the product data. Never invent a brand, flavour, barcode or attribute.",
  "No generic words alone (like 'milk' or 'drink') unless they are part of a fuller phrase. No duplicates. No filler.",
].join(" ");

export function tagUserPrompt(p: ProductForTags & { category?: string | null; notes?: string | null }): string {
  return [
    `Product name: ${p.name}`,
    p.brand ? `Brand: ${p.brand}` : null,
    p.unit ? `Size / unit: ${p.unit}` : null,
    p.category ? `Category: ${p.category}` : null,
    p.barcode ? `Barcode: ${p.barcode}` : null,
    p.notes ? `Notes: ${p.notes}` : null,
  ].filter(Boolean).join("\n");
}
