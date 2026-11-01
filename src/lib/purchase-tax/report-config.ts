import { paymentsForEntry } from "./payments";
import { summarizeStatement, statementMoney, treatmentLabel, type LedgerStatementRow } from "./ledger-statement-data";

export type Language = "en" | "ar" | "bi";
export const COLUMNS = [
  ["date", "Purchase Date", "تاريخ الشراء", "Transaction", 27],
  ["invoiceDate", "Tax Invoice Date", "تاريخ الفاتورة الضريبية", "Transaction", 29],
  ["invoice", "Tax Invoice Number", "رقم الفاتورة الضريبية", "Transaction", 38],
  ["reference", "Purchase Reference", "مرجع الشراء", "Transaction", 50],
  ["verification", "Verification Status", "حالة التحقق", "Transaction", 28],
  ["supplier", "Supplier Short Name", "اسم المورد المختصر", "Supplier", 40],
  ["legal", "Supplier English Legal Name", "الاسم القانوني الإنجليزي للمورد", "Supplier", 60],
  ["arabic", "Supplier Arabic Legal Name", "الاسم القانوني العربي للمورد", "Supplier", 60],
  ["vatNumber", "Supplier VAT Number", "الرقم الضريبي للمورد", "Supplier", 37],
  ["cr", "Supplier CR Number", "رقم السجل التجاري للمورد", "Supplier", 35],
  ["net", "Before VAT (SAR)", "قبل الضريبة (ريال)", "Purchase amounts", 31],
  ["rate", "VAT Rate", "نسبة الضريبة", "Purchase amounts", 24],
  ["vat", "VAT Amount (SAR)", "الضريبة (ريال)", "Purchase amounts", 31],
  ["gross", "After VAT (SAR)", "بعد الضريبة (ريال)", "Purchase amounts", 31],
  ["treatment", "VAT Treatment", "المعاملة الضريبية", "VAT", 42],
  ["classification", "Purchase Classification", "تصنيف المشتريات", "VAT", 36],
  ["recoverability", "Input VAT Recoverable Status", "حالة استرداد ضريبة المدخلات", "VAT", 36],
  ["eligible", "Recoverable Input VAT (SAR)", "ضريبة المدخلات القابلة للاسترداد", "VAT", 34],
  ["nonRecoverable", "Non-Recoverable VAT (SAR)", "الضريبة غير القابلة للاسترداد", "VAT", 34],
  ["cash", "Cash Paid (SAR)", "المدفوع نقداً (ريال)", "Payment", 31],
  ["bank", "Bank Paid (SAR)", "المدفوع بنكياً (ريال)", "Payment", 31],
  ["due", "Remaining Due (SAR)", "المتبقي المستحق (ريال)", "Payment", 31],
  ["payment", "Payment Status", "حالة الدفع", "Payment", 34],
  ["shop", "Shop Name", "اسم المحل", "Additional", 40],
  ["purchaser", "Purchaser Name", "اسم المشتري", "Additional", 42],
  ["notes", "Notes", "ملاحظات", "Additional", 60],
] as const;
export type ColumnId = typeof COLUMNS[number][0];
export const SECTIONS = [
  ["business", "Business Information", "بيانات المنشأة"], ["period", "Report Period & Applied Filters", "الفترة والفلاتر المطبقة"],
  ["financial", "Financial Summary", "الملخص المالي"], ["details", "Detailed Transaction Table", "جدول المعاملات التفصيلي"],
  ["suppliers", "Supplier-wise Summary", "ملخص الموردين"], ["treatments", "VAT Treatment Summary", "ملخص المعاملة الضريبية"],
  ["reconciliation", "Input VAT Reconciliation", "تسوية ضريبة المدخلات"], ["payments", "Payment Summary", "ملخص المدفوعات"],
  ["grand", "Grand Total", "الإجمالي العام"], ["footer", "Report Footer", "تذييل التقرير"],
] as const;
export type SectionId = typeof SECTIONS[number][0];
export const SHOP_FIELDS = [
  ["name", "Shop Name", "اسم المحل"],
  ["legalName", "Shop English Legal Name", "الاسم القانوني الإنجليزي للمحل"],
  ["arabicLegalName", "Shop Arabic Legal Name", "الاسم القانوني العربي للمحل"],
  ["vat", "Shop VAT Number", "الرقم الضريبي للمحل"],
  ["cr", "Shop CR Number", "رقم السجل التجاري للمحل"],
  ["address", "Shop Address", "عنوان المحل"],
  ["mobile", "Shop Mobile Number", "رقم جوال المحل"],
] as const;
export type ShopField = typeof SHOP_FIELDS[number][0];
export type ShopInformationSettings = Record<ShopField, boolean>;
export const defaultShopInformation = (): ShopInformationSettings => ({ name: true, legalName: false, arabicLegalName: false, vat: true, cr: false, address: true, mobile: false });
export type ReportConfig = {
  version: 1; language: Language; pageSize: "a4" | "a3"; orientation: "auto" | "portrait" | "landscape";
  spacing: "compact" | "standard"; fontSize: "small" | "medium" | "large";
  columns: ColumnId[]; grouping: "none" | "supplier" | "date" | "shop" | "treatment" | "purchaser";
  sorting: "newest" | "oldest" | "supplierAsc" | "supplierDesc" | "gross" | "vat";
  sections: SectionId[]; subtotals: boolean; transactionCount: boolean;
  shopInformation: ShopInformationSettings;
};
export const DEFAULT_COLUMNS: ColumnId[] = ["date", "invoice", "supplier", "vatNumber", "net", "rate", "vat", "gross"];
export const DEFAULT_TEMPLATE_NAME = "Saudi Purchase VAT Ledger";
export const defaultReportConfig = (): ReportConfig => ({ version: 1, language: "en", pageSize: "a4", orientation: "landscape", spacing: "standard", fontSize: "medium", columns: [...DEFAULT_COLUMNS], grouping: "supplier", sorting: "oldest", sections: ["business", "period", "financial", "details", "treatments", "reconciliation", "grand", "footer"], subtotals: true, transactionCount: true, shopInformation: defaultShopInformation() });
export function normalizeReportConfig(value: unknown): ReportConfig {
  const d = defaultReportConfig(); if (!value || typeof value !== "object") return d;
  const r = value as Record<string, unknown>;
  for (const k of ["language", "pageSize", "orientation", "spacing", "fontSize", "grouping", "sorting"] as const) {
    const allowed = { language: ["en", "ar", "bi"], pageSize: ["a4", "a3"], orientation: ["auto", "portrait", "landscape"], spacing: ["compact", "standard"], fontSize: ["small", "medium", "large"], grouping: ["none", "supplier", "date", "shop", "treatment", "purchaser"], sorting: ["newest", "oldest", "supplierAsc", "supplierDesc", "gross", "vat"] };
    if (typeof r[k] === "string" && allowed[k].includes(r[k] as never)) Object.assign(d, { [k]: r[k] });
  }
  if (Array.isArray(r.columns)) d.columns = [...new Set(r.columns.filter((c): c is ColumnId => COLUMNS.some(x => x[0] === c)))];
  if (Array.isArray(r.sections)) d.sections = [...new Set(r.sections.filter((c): c is SectionId => SECTIONS.some(x => x[0] === c)))];
  if (typeof r.subtotals === "boolean") d.subtotals = r.subtotals;
  if (typeof r.transactionCount === "boolean") d.transactionCount = r.transactionCount;
  if (r.shopInformation && typeof r.shopInformation === "object") {
    const saved = r.shopInformation as Record<string, unknown>;
    for (const [key] of SHOP_FIELDS) if (typeof saved[key] === "boolean") d.shopInformation[key] = saved[key];
  }
  return d;
}
export function validateReportConfig(c: ReportConfig) {
  if (c.sections.includes("details") && !c.columns.length) return "Select at least one transaction column.";
  if (!c.sections.some(s => ["financial", "details", "suppliers", "treatments", "reconciliation", "payments", "grand"].includes(s))) return "Enable at least one financial or transaction section.";
  return null;
}
export const label = (language: Language, en: string, ar: string) => language === "ar" ? ar : language === "bi" ? `${en}\n${ar}` : en;
/** Compact bilingual label: English and Arabic side by side on one line (bi only). */
export const inlineLabel = (language: Language, en: string, ar: string) => language === "bi" ? `${en} | ${ar}` : label(language, en, ar);
const enums: Record<string, [string, string]> = {
  standard: ["Standard-rated", "خاضع للنسبة الأساسية"], zero: ["Zero-rated", "خاضع لنسبة الصفر"], exempt: ["Exempt", "معفى"], out_of_scope: ["Out of scope", "خارج النطاق"],
  domestic: ["Domestic", "محلي"], import: ["Import — customs VAT not determined", "استيراد — ضريبة الجمارك غير محددة"], reverse_charge: ["Reverse charge", "الاحتساب العكسي"],
  verified: ["Verified", "تم التحقق"], fully_paid: ["Fully Paid", "مدفوع بالكامل"], partially_paid: ["Partially Paid", "مدفوع جزئياً"], fully_due: ["Fully Due", "مستحق بالكامل"],
  recoverable: ["Recoverable", "قابل للاسترداد"], nonRecoverable: ["Non-recoverable", "غير قابل للاسترداد"], unknown: ["Not assessed", "غير مقيم"],
};
export const enumLabel = (key: string | null | undefined, language: Language) => { const v = enums[key ?? "unknown"]; return v ? inlineLabel(language, ...v) : key || inlineLabel(language, "Unavailable", "غير متوفر"); };
export function supplierName(r: LedgerStatementRow, language: Language) {
  const s = r.purchaser_companies;
  return language === "ar" ? s?.arabic_name || s?.legal_name || s?.name || "غير متوفر" : language === "bi" ? [s?.legal_name || s?.name, s?.arabic_name].filter(Boolean).join(" | ") || "Unavailable | غير متوفر" : s?.legal_name || s?.name || "Unavailable";
}
export function columnValue(id: ColumnId, r: LedgerStatementRow, language: Language): string {
  const p = paymentsForEntry(r), missing = label(language, "Unavailable", "غير متوفر");
  const values: Record<ColumnId, string | null | undefined> = {
    date: r.entry_date, invoiceDate: r.invoice_date, invoice: r.invoice_no, reference: r.id, verification: enumLabel(r.status, language), supplier: language === "ar" ? r.purchaser_companies?.arabic_name || r.purchaser_companies?.name : r.purchaser_companies?.name,
    legal: r.purchaser_companies?.legal_name, arabic: r.purchaser_companies?.arabic_name, vatNumber: r.supplier_vat_no, cr: r.purchaser_companies?.cr_number,
    net: statementMoney(Number(r.net_halalas)), rate: r.vat_rate_bp == null ? missing : `${Number(r.vat_rate_bp) / 100}%`, vat: statementMoney(Number(r.vat_halalas)), gross: statementMoney(Number(r.gross_halalas)),
    treatment: enumLabel(r.vat_treatment, language), classification: enumLabel(r.classification, language), recoverability: enumLabel(r.recoverable === true ? "recoverable" : r.recoverable === false ? "nonRecoverable" : "unknown", language),
    eligible: r.recoverable == null ? missing : statementMoney(r.recoverable ? Number(r.vat_halalas) : 0), nonRecoverable: r.recoverable == null ? missing : statementMoney(r.recoverable ? 0 : Number(r.vat_halalas)),
    cash: statementMoney(p.cash), bank: statementMoney(p.bank), due: statementMoney(p.outstanding), payment: enumLabel(p.outstanding === 0 ? "fully_paid" : p.cash + p.bank > 0 ? "partially_paid" : "fully_due", language),
    shop: r.shop_name, purchaser: r.purchaser_name, notes: r.notes,
  };
  return values[id] || missing;
}
export function reportGroups(input: LedgerStatementRow[], c: ReportConfig) {
  const rows = summarizeStatement(input).rows.sort((a, b) => {
    const name = (r: LedgerStatementRow) => r.purchaser_companies?.name || "";
    const t = c.sorting === "gross" ? Number(b.gross_halalas) - Number(a.gross_halalas) : c.sorting === "vat" ? Number(b.vat_halalas) - Number(a.vat_halalas) : c.sorting === "supplierAsc" ? name(a).localeCompare(name(b)) : c.sorting === "supplierDesc" ? name(b).localeCompare(name(a)) : (a.entry_date || "").localeCompare(b.entry_date || "") * (c.sorting === "newest" ? -1 : 1);
    return t || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
  });
  const m = new Map<string, { key: string; title: string; rows: LedgerStatementRow[] }>();
  for (const r of rows) {
    const key = c.grouping === "supplier" ? r.company_id || `unknown:${r.id}` : c.grouping === "date" ? r.entry_date || "unknown" : c.grouping === "shop" ? r.shop_id || "unknown" : c.grouping === "purchaser" ? r.created_by || `unknown:${r.id}` : c.grouping === "treatment" ? treatmentLabel(r) : "all";
    const title = c.grouping === "supplier" ? supplierName(r, c.language) : c.grouping === "date" ? r.entry_date : c.grouping === "shop" ? r.shop_name : c.grouping === "purchaser" ? r.purchaser_name : c.grouping === "treatment" ? `${enumLabel(r.vat_treatment, c.language)} · ${enumLabel(r.classification, c.language)}` : "";
    const group = m.get(key) || { key, title: title ?? label(c.language, "Unavailable", "غير متوفر"), rows: [] }; group.rows.push(r); m.set(key, group);
  }
  return [...m.values()];
}
export function reportColumnBands(c: ReportConfig) {
  const limit = (c.pageSize === "a3" ? (reportOrientation(c) === "landscape" ? 392 : 269) : reportOrientation(c) === "landscape" ? 269 : 182);
  const bands: ColumnId[][] = []; let band: ColumnId[] = [], width = 0;
  for (const id of c.columns) { const w = COLUMNS.find(x => x[0] === id)?.[4] ?? 40; if (width + w > limit && band.length) { bands.push(band); band = []; width = 0; } band.push(id); width += w; }
  if (band.length) bands.push(band); return bands;
}
export function reportOrientation(c: ReportConfig): "portrait" | "landscape" {
  return c.orientation === "auto" ? c.columns.reduce((n, id) => n + (COLUMNS.find(x => x[0] === id)?.[4] ?? 40), 0) > (c.pageSize === "a3" ? 269 : 182) && c.sections.includes("details") ? "landscape" : "portrait" : c.orientation;
}
export function initialReportTemplate<T extends { id: string; name: string; configuration: unknown; is_default: boolean }>(templates: T[]) {
  const saved = templates.find(t => t.is_default);
  return { config: saved ? normalizeReportConfig(saved.configuration) : defaultReportConfig(), selected: saved?.id ?? "", name: saved?.name ?? DEFAULT_TEMPLATE_NAME };
}
export function recoverableVatDisplay(rows: LedgerStatementRow[], language: Language) {
  const report = summarizeStatement(rows);
  return report.rows.length === 0 || report.rows.some(r => r.recoverable == null)
    ? label(language, "Not Assessed", "غير مقيم") : statementMoney(report.totals.eligible);
}
