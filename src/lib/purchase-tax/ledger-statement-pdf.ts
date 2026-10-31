import { jsPDF } from "jspdf";
import autoTable, { type RowInput } from "jspdf-autotable";
import fontAsset from "@/assets/purchase-tax-amiri.asset.json";
import type { SharedSeller } from "@/lib/invoice-shared-settings";
import { sellerAddress } from "@/lib/invoice-shared-settings";
import { summarizeStatement, statementMoney as money, type LedgerStatementRow } from "./ledger-statement-data";

import { COLUMNS, columnValue, defaultReportConfig, label, reportColumnBands, reportGroups, reportOrientation, supplierName, validateReportConfig, type SectionId } from "./report-config";

// PDF-only print palette; never affects application theme or invoice renderers.
const PRINT = { ink: "#182D2A", green: "#205D4C", muted: "#52615D", line: "#CBD5D0", stripe: "#F1F5F3" };
export type LedgerPdfInput = { rows: LedgerStatementRow[]; from: string; to: string; shop: string; supplier: string; purchaser?: string; search?: string; shopId?: string; supplierId?: string; seller?: Partial<SharedSeller> | null; generatedAt?: Date };
let fontPromise: Promise<string> | undefined;
async function fontData() {
  fontPromise ??= fetch(fontAsset.url).then(async r => {
    if (!r.ok) throw new Error("The report font could not be loaded. Please retry.");
    const bytes = new Uint8Array(await r.arrayBuffer());
    let binary = ""; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(binary);
  }).catch(e => { fontPromise = undefined; throw e; });
  return fontPromise;
}
export async function buildLedgerStatementPdf(input: LedgerPdfInput, config = defaultReportConfig()) {
  const error = validateReportConfig(config); if (error) throw new Error(error);
  const doc = new jsPDF({ format: config.pageSize, orientation: reportOrientation(config), unit: "mm" });
  doc.addFileToVFS("Amiri.ttf", await fontData()); doc.addFont("Amiri.ttf", "Report", "normal"); doc.setFont("Report", "normal");
  doc.setProperties({ title: "Purchase Tax Ledger Statement", subject: "Internal purchase VAT register", creator: "Shriah ERP" });
  const tr = (en: string, ar: string) => label(config.language, en, ar);
  const rtl = config.language === "ar";
  const report = summarizeStatement(input.rows), t = report.totals;
  const size = { small: 10, medium: 11, large: 12 }[config.fontSize];
  const generated = (input.generatedAt ?? new Date()).toLocaleString("en-GB", { timeZone: "Asia/Riyadh" });
  const period = `${input.from} — ${input.to}`;
  const business = (rtl ? input.seller?.legal_name_ar || input.seller?.legal_name : input.seller?.legal_name) || tr("Business name unavailable", "اسم المنشأة غير متوفر");
  let y = 17;
  const pageWidth = () => doc.internal.pageSize.getWidth();
  const room = (height: number) => { if (y + height > doc.internal.pageSize.getHeight() - 26) { doc.addPage(); y = 25; } };
  const text = (value: string, fontSize = size, color = PRINT.ink, keepTogether = false) => {
    doc.setFontSize(fontSize); doc.setTextColor(color);
    const lines: string[] = doc.splitTextToSize(value, pageWidth() - 28);
    if (keepTogether) room(lines.length * fontSize * 0.5 + 2);
    for (const line of lines) { room(fontSize * 0.5 + 2); const ar = /[\u0600-\u06ff]/.test(line); doc.text(line, ar || rtl ? pageWidth() - 14 : 14, y, { align: ar || rtl ? "right" : "left" }); y += fontSize * 0.5; } y += 2;
  };
  const section = (en: string, ar: string) => { room(30); y += 3; text(tr(en, ar), 13, PRINT.green); };
  const table = (head: string[], body: RowInput[], widths?: number[]) => {
    const columnStyles: Record<number, { cellWidth?: number; halign?: "right" | "left" }> = {};
    widths?.forEach((w, i) => { columnStyles[i] = { cellWidth: w }; });
    autoTable(doc, { startY: y, margin: { top: 25, left: 14, right: 14, bottom: 26 }, head: [head], body,
      styles: { font: "Report", fontStyle: "normal", fontSize: size, cellPadding: config.spacing === "compact" ? 1.6 : 2.5, textColor: PRINT.ink, lineColor: PRINT.line, overflow: "linebreak", halign: rtl ? "right" : "left" },
      headStyles: { fillColor: PRINT.green, textColor: "#FFFFFF", fontStyle: "normal" }, alternateRowStyles: { fillColor: PRINT.stripe },
      columnStyles, rowPageBreak: "avoid", showHead: "everyPage",
      didParseCell: data => { if (data.cell.text.some(v => /[\u0600-\u06ff]/.test(v))) data.cell.styles.halign = "right"; },
    });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  };
  const amountHead = [tr("Before VAT (SAR)", "قبل الضريبة (ريال)"), tr("VAT (SAR)", "الضريبة (ريال)"), tr("After VAT (SAR)", "بعد الضريبة (ريال)")];
  const amounts = (v: {net: number; vat: number; gross: number}) => [money(v.net), money(v.vat), money(v.gross)];
  const count = (n: number) => `${n} ${tr("purchases", "مشتريات")}`;
  const on = (s: SectionId) => config.sections.includes(s);
  text(tr("PURCHASE TAX LEDGER STATEMENT", "كشف سجل ضريبة المدخلات للمشتريات"), 18, PRINT.green);
  if (on("business")) {
    text(business, 13); if (config.language === "bi" && input.seller?.legal_name_ar) text(input.seller.legal_name_ar, 13);
    text(`${tr("Business VAT Registration", "الرقم الضريبي للمنشأة")}: ${input.seller?.vat_number || tr("Unavailable", "غير متوفر")}`);
    const address = input.seller ? sellerAddress(input.seller) : ""; if (address || input.seller?.additional_address) text(`${tr("Address", "العنوان")}: ${address || input.seller?.additional_address}`);
  }
  if (on("period")) {
    section("Report period & applied filters", "الفترة والفلاتر المطبقة");
    table([tr("Filter", "الفلتر"), tr("Active value", "القيمة المطبقة")], [
      [tr("Period", "الفترة"), period], [tr("Shop", "المحل"), input.shopId ? input.shop : tr("All shops", "جميع المحلات")],
      [tr("Supplier", "المورد"), input.supplierId ? input.supplier : tr("All suppliers", "جميع الموردين")],
      [tr("Verification", "التحقق"), tr("Verified purchases only", "المشتريات المتحقق منها فقط")],
      ...(input.purchaser ? [[tr("Purchaser", "المشتري"), input.purchaser]] : []), ...(input.search ? [[tr("Search", "البحث"), input.search]] : []),
      ...(config.transactionCount ? [[tr("Transactions", "المعاملات"), String(report.rows.length)]] : []), [tr("Generated (Riyadh)", "تاريخ الإنشاء (الرياض)"), generated],
    ]);
  }
  if (on("financial")) { section("Financial summary", "الملخص المالي"); table(amountHead, [amounts(t)]); }
  if (on("reconciliation")) {
    section("Input VAT reconciliation", "تسوية ضريبة المدخلات");
    table([tr("Recorded measure", "المقياس المسجل"), "SAR / ريال"], [
      [tr("Recorded input VAT", "ضريبة المدخلات المسجلة"), money(t.vat)], [tr("Recoverable input VAT", "ضريبة المدخلات القابلة للاسترداد"), money(t.eligible)],
      [tr("Non-recoverable input VAT", "ضريبة المدخلات غير القابلة للاسترداد"), money(t.nonRecoverable)], [tr("Eligibility pending review", "الأهلية قيد المراجعة"), money(t.pending)],
      [tr("VAT adjustments", "تعديلات الضريبة"), tr("Not separately tracked", "غير متتبعة بشكل منفصل")],
    ]);
  }
  if (on("suppliers")) {
    section("Supplier-wise summary", "ملخص الموردين");
    table([tr("Supplier", "المورد"), ...(config.transactionCount ? [tr("Purchases", "المشتريات")] : []), ...amountHead], report.suppliers.map(g => [g.rows[0] ? supplierName(g.rows[0], config.language) : "", ...(config.transactionCount ? [String(g.rows.length)] : []), ...amounts(g)]));
  }
  if (on("treatments")) {
    section("VAT treatment summary", "ملخص المعاملة الضريبية");
    const groups = reportGroups(input.rows, { ...config, grouping: "treatment" });
    table([tr("Recorded category", "الفئة المسجلة"), ...amountHead, tr("Recoverable VAT", "الضريبة القابلة للاسترداد")], groups.map(g => { const s = summarizeStatement(g.rows).totals; return [g.title, ...amounts(s), g.rows.every(r => r.recoverable == null) ? tr("Not assessed", "غير مقيم") : money(s.eligible)]; }));
  }
  if (on("details")) {
    section("Detailed transaction register", "سجل المعاملات التفصيلي");
    for (const group of reportGroups(input.rows, config)) {
      if (config.grouping !== "none") { room(35); text(group.title, 12, PRINT.green); if (config.transactionCount) text(count(group.rows.length));
        if (config.grouping === "supplier") text(`${tr("Supplier VAT", "الرقم الضريبي للمورد")}: ${[...new Set(group.rows.map(r => r.supplier_vat_no || tr("Unavailable", "غير متوفر")))].join(" / ")}`);
      }
      const bands = reportColumnBands(config);
      bands.forEach((band, i) => {
        if (i > 0) { doc.addPage(); y = 25; text(`${group.title} — ${tr("Column continuation", "استكمال الأعمدة")} ${i + 1}/${bands.length}`, 12, PRINT.green); }
        const cols = band.map(id => COLUMNS.find(c => c[0] === id)).filter(c => c !== undefined);
        const weights = cols.map(c => c[4]); const sum = weights.reduce((a, b) => a + b, 0);
        // Sequential column bands preserve exact order without reducing fonts to fit.
        table(cols.map(c => tr(c[1], c[2])), group.rows.map(r => band.map(id => columnValue(id, r, config.language))), weights.map(w => w / sum * (pageWidth() - 28)));
      });
      if (config.subtotals && config.grouping !== "none") { const sub = summarizeStatement(group.rows).totals; section("Group subtotal", "الإجمالي الفرعي للمجموعة"); table(amountHead, [amounts(sub)]); }
    }
  }
  if (on("payments")) { section("Payment summary — separate from VAT", "ملخص المدفوعات — منفصل عن الضريبة"); table([tr("Cash paid (SAR)", "المدفوع نقداً (ريال)"), tr("Bank paid (SAR)", "المدفوع بنكياً (ريال)"), tr("Outstanding due (SAR)", "المستحق المتبقي (ريال)")], [[money(t.cash), money(t.bank), money(t.due)]]); }
  if (on("grand")) { section("Grand total", "الإجمالي العام"); table([...(config.transactionCount ? [tr("Purchases", "المشتريات")] : []), ...amountHead], [[...(config.transactionCount ? [String(report.rows.length)] : []), ...amounts(t)]]); }
  if (on("footer")) {
    doc.setFontSize(10);
    const footerHeight = [
      tr("Internal supporting VAT record. Not an official ZATCA VAT return or certified tax document. Original tax invoices remain required.", "سجل داخلي داعم للضريبة. ليس إقراراً رسمياً لضريبة القيمة المضافة لدى هيئة الزكاة والضريبة والجمارك أو مستنداً ضريبياً معتمداً. تبقى الفواتير الضريبية الأصلية مطلوبة."),
      tr("Imports do not establish customs VAT payment. Returns and credit-note adjustments are not separately tracked. Supplier due is not VAT due; recorded VAT is not automatically deductible or refundable.", "سجلات الاستيراد لا تثبت دفع ضريبة الجمارك. المرتجعات وتعديلات الإشعارات الدائنة غير متتبعة بشكل منفصل. مستحق المورد ليس ضريبة مستحقة؛ والضريبة المسجلة ليست قابلة للخصم أو الاسترداد تلقائياً."),
    ].reduce((height, value) => height + doc.splitTextToSize(value, pageWidth() - 28).length * 5 + 2, 0);
    // Use the available area above the footer rule rather than orphaning a final line.
    if (y + footerHeight <= doc.internal.pageSize.getHeight() - 22) y -= 4;
    text(tr("Internal supporting VAT record. Not an official ZATCA VAT return or certified tax document. Original tax invoices remain required.", "سجل داخلي داعم للضريبة. ليس إقراراً رسمياً لضريبة القيمة المضافة لدى هيئة الزكاة والضريبة والجمارك أو مستنداً ضريبياً معتمداً. تبقى الفواتير الضريبية الأصلية مطلوبة."), 10, PRINT.muted);
    text(tr("Imports do not establish customs VAT payment. Returns and credit-note adjustments are not separately tracked. Supplier due is not VAT due; recorded VAT is not automatically deductible or refundable.", "سجلات الاستيراد لا تثبت دفع ضريبة الجمارك. المرتجعات وتعديلات الإشعارات الدائنة غير متتبعة بشكل منفصل. مستحق المورد ليس ضريبة مستحقة؛ والضريبة المسجلة ليست قابلة للخصم أو الاسترداد تلقائياً."), 10, PRINT.muted);
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); const w = pageWidth(), h = doc.internal.pageSize.getHeight();
    if (p > 1) { doc.setFontSize(10); doc.setTextColor(PRINT.green); doc.text(tr("Purchase Tax Ledger", "سجل ضريبة المشتريات").replace(/\n/g, " / "), rtl ? w - 14 : 14, 13, { align: rtl ? "right" : "left" }); }
    if (on("footer")) { doc.setDrawColor(PRINT.line); doc.line(14, h - 20, w - 14, h - 20); doc.setFontSize(9); doc.setTextColor(PRINT.muted); doc.text(`${tr("Page", "صفحة").replace(/\n/g, " / ")} ${p} / ${pages}`, w - 14, h - 14, { align: "right" }); doc.text(period, 14, h - 14); }
  }
  return { blob: doc.output("blob"), name: `Purchase_Tax_Ledger_${input.from}_to_${input.to}.pdf`, doc };
}
