import ArabicReshaper from "arabic-reshaper";
import bidiFactory from "bidi-js";

// jsPDF draws each codepoint's glyph without OpenType shaping, so Arabic must be
// converted to contextual presentation forms and reordered to visual (RTL) order
// before measuring or drawing. Wrapping always happens on the logical text first;
// each resulting line is then shaped — this keeps RTL line order top-to-bottom.
const bidi = bidiFactory();
const ARABIC_RE = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;

export const hasArabic = (value: string) => ARABIC_RE.test(value);

/** Reshape + bidi-reorder one single-line string into visual order. Non-Arabic lines pass through unchanged. */
export function shapeLine(line: string): string {
  if (!hasArabic(line)) return line;
  const reshaped = ArabicReshaper.convertArabic(line);
  const levels = bidi.getEmbeddingLevels(reshaped, "rtl");
  return bidi.getReorderedString(reshaped, levels);
}

/** Shape every line of a possibly multi-line string. */
export const shapeText = (value: string) => value.split("\n").map(shapeLine).join("\n");
