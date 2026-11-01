import { inlineLabel, type ColumnId, type Language, type ReportConfig } from "./report-config";
import type { LedgerStatementRow } from "./ledger-statement-data";
import { columnValue } from "./report-config";

// Short PDF header labels; the Report Builder keeps the detailed names.
const SHORT_LABELS: Record<ColumnId, [string, string]> = {
  date: ["Date", "التاريخ"], invoiceDate: ["Invoice Date", "تاريخ الفاتورة"], invoice: ["Invoice No.", "رقم الفاتورة"],
  reference: ["Reference", "المرجع"], verification: ["Status", "الحالة"], supplier: ["Supplier", "المورد"],
  legal: ["Legal Name", "الاسم القانوني"], arabic: ["Arabic Name", "الاسم العربي"], vatNumber: ["VAT No.", "الرقم الضريبي"],
  cr: ["CR No.", "رقم السجل"], net: ["Before VAT", "قبل الضريبة"], rate: ["Rate", "النسبة"], vat: ["VAT", "الضريبة"],
  gross: ["After VAT", "بعد الضريبة"], treatment: ["VAT Treatment", "المعاملة الضريبية"], classification: ["Classification", "التصنيف"],
  recoverability: ["Recoverable", "الاسترداد"], eligible: ["Recov. VAT", "ضريبة قابلة للاسترداد"], nonRecoverable: ["Non-Recov. VAT", "ضريبة غير قابلة"],
  cash: ["Cash", "نقداً"], bank: ["Bank", "بنكي"], due: ["Due", "مستحق"], payment: ["Payment", "الدفع"],
  shop: ["Shop", "المحل"], purchaser: ["Purchaser", "المشتري"], notes: ["Notes", "ملاحظات"],
};
// Bilingual headers sit side by side ("Date | التاريخ"); autoTable wraps to two lines when a column is too narrow.
export const headerLabel = (id: ColumnId, language: Language) => inlineLabel(language, ...SHORT_LABELS[id]);

// Identifiers and money must never wrap or truncate; descriptive text may wrap.
const NOWRAP = new Set<ColumnId>(["date", "invoiceDate", "invoice", "reference", "vatNumber", "cr", "rate", "net", "vat", "gross", "eligible", "nonRecoverable", "cash", "bank", "due"]);

export type Measure = (text: string, fontPt: number) => number; // returns mm
export type FitPlan = {
  pageSize: "a4" | "a3";
  orientation: "portrait" | "landscape";
  fontSize: number; // table font, never below 8pt
  widths: number[]; // mm per column, exactly the printable width
  layout: "table" | "multiline";
  compact: boolean; // tight cell padding required to fit
  warning: string | null;
};

const PAGE_WIDTH = { a4: { portrait: 210, landscape: 297 }, a3: { portrait: 297, landscape: 420 } } as const;
const MARGINS = 28; // 14mm each side
export const printableWidth = (pageSize: "a4" | "a3", orientation: "portrait" | "landscape") => PAGE_WIDTH[pageSize][orientation] - MARGINS;

// Hyphens are valid break points, so UUID-style references can wrap between segments.
const longestWord = (text: string) => text.split(/[\s/\u002d]+/).reduce((a, b) => (b.length > a.length ? b : a), "");

/** Rough text width for live warnings before the PDF font is loaded; the generator measures exactly. */
export const approximateMeasure: Measure = (text, pt) => {
  let units = 0;
  for (const ch of text) units += /[\u0600-\u06ff]/.test(ch) ? 0.56 : ch === " " ? 0.28 : /[0-9.,%]/.test(ch) ? 0.5 : 0.46;
  return units * pt * 0.3528;
};

function columnBounds(id: ColumnId, rows: LedgerStatementRow[], config: ReportConfig, measure: Measure, fontPt: number, compact: boolean) {
  const pad = (compact ? 1.3 : 1.8) * 2 + 0.6;
  const head = headerLabel(id, config.language);
  const values = rows.map(r => columnValue(id, r, config.language));
  // Bilingual cells carry an Arabic line alongside English; descriptive columns claim
  // extra width so Arabic words stay whole instead of wrapping letter-by-letter.
  const biBoost = config.language === "bi" ? 1.3 : 1;
  // Headers may wrap to two lines, so only their longest word sets the minimum.
  const headMin = measure(longestWord(head), fontPt);
  if (NOWRAP.has(id)) {
    // Identifiers and amounts never wrap or truncate: the widest value sets the width.
    const content = Math.max(headMin, ...values.map(v => measure(v, fontPt)), 8);
    const min = content + pad;
    return { min, desired: Math.max(measure(head, fontPt) + pad, min * 1.25 + 4) };
  }
  const minContent = Math.max(headMin, ...values.map(v => measure(longestWord(v), fontPt)), 12);
  const min = minContent + pad;
  // Descriptive text wraps, so it claims a larger share of spare width than fixed-width columns.
  const desired = Math.min(Math.max(measure(head, fontPt) + pad, ...values.map(v => measure(v, fontPt) * biBoost + pad), min * 1.6 * biBoost + 6), 55 * biBoost + pad);
  return { min, desired };
}

function distribute(printable: number, mins: number[], desireds: number[]) {
  const extra = Math.max(printable - mins.reduce((a, b) => a + b, 0), 0);
  const weights = desireds.map((d, i) => Math.max(d - mins[i], 0));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const widths = mins.map((m, i) => m + (totalWeight > 0 ? extra * (weights[i] / totalWeight) : extra / mins.length));
  widths[widths.length - 1] += printable - widths.reduce((a, b) => a + b, 0); // exact fit, no rounding overflow
  return widths;
}

/**
 * Plans the transaction table so every selected column stays together within one
 * page width: proportional measured widths, 10→9→8pt fonts, auto orientation,
 * A3 recommendation, and a compact multi-line fallback for very wide reports.
 */
export function planLedgerTable(columns: ColumnId[], rows: LedgerStatementRow[], config: ReportConfig, measure: Measure): FitPlan {
  const orientations: ("portrait" | "landscape")[] = config.orientation === "auto" ? ["portrait", "landscape"] : [config.orientation];
  const candidates = orientations.map(orientation => ({ pageSize: config.pageSize, orientation }));
  // Prefer a readable font over a squeezed one: try 10/9pt across orientations before 8pt.
  for (const round of [[10, 9], [8]]) {
    for (const candidate of candidates) {
      const printable = printableWidth(candidate.pageSize, candidate.orientation);
      for (const fontSize of round) {
        const compact = config.spacing === "compact" || fontSize === 8;
        const bounds = columns.map(id => columnBounds(id, rows, config, measure, fontSize, compact));
        const mins = bounds.map(b => b.min);
        if (mins.reduce((a, b) => a + b, 0) > printable) continue;
        const switched = config.orientation === "auto" && candidate.orientation === "landscape";
        return {
          ...candidate, fontSize, layout: "table", compact, widths: distribute(printable, mins, bounds.map(b => b.desired)),
          warning: switched ? "Landscape orientation was applied automatically so all selected columns fit together." : null,
        };
      }
    }
  }
  // Nothing fit legibly at 8pt: keep every transaction intact in a compact multi-line layout.
  const orientation = config.orientation === "auto" ? "landscape" : config.orientation;
  const warning = config.pageSize === "a4"
    ? "The selected columns are too wide for A4. A3 Landscape is recommended; a compact multi-line transaction layout was used instead."
    : "The selected columns are too wide even for A3 Landscape; a compact multi-line transaction layout was used.";
  return { pageSize: config.pageSize, orientation, fontSize: 9, widths: [], layout: "multiline", compact: true, warning };
}
