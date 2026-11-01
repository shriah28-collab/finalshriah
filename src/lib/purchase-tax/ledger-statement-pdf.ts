import { jsPDF } from "jspdf";
import autoTable, { type RowInput } from "jspdf-autotable";
import fontAsset from "@/assets/purchase-tax-amiri.asset.json";
import type { SharedSeller } from "@/lib/invoice-shared-settings";
import { sellerAddress } from "@/lib/invoice-shared-settings";
import { summarizeStatement, statementMoney as money, type LedgerStatementRow } from "./ledger-statement-data";

import { columnValue, defaultReportConfig, inlineLabel, label, reportGroups, reportOrientation, recoverableVatDisplay, SHOP_FIELDS, supplierName, validateReportConfig, type SectionId } from "./report-config";
import { headerLabel, planLedgerTable, printableWidth, type FitPlan } from "./smart-fit";
import { hasArabic } from "./arabic-text";
import { visibleShopInformation, type ReportShop } from "./shop-report-information";

// Saudi VAT register print palette; isolated from application and invoice styling.
const PRINT = { ink: "#182D2A", green: "#205D4C", muted: "#52615D", line: "#CBD5D0", stripe: "#F1F5F3" };
export type LedgerPdfInput = { rows: LedgerStatementRow[]; from: string; to: string; shop: string; supplier: string; purchaser?: string; search?: string; shopId?: string; supplierId?: string; seller?: Partial<SharedSeller> | null; generatedAt?: Date; shops?: ReportShop[] };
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
  const font = await fontData();
  // Measure with a scratch document so the real document is created with the planned page size and orientation.
  const scratch = new jsPDF({ unit: "mm" });
  scratch.addFileToVFS("Amiri.ttf", font); scratch.addFont("Amiri.ttf", "Report", "normal"); scratch.setFont("Report", "normal");
  // Measure each line with the real font; jsPDF shapes Arabic internally, so raw text measures truthfully.
  const measure = (text: string, fontPt: number) => { scratch.setFontSize(fontPt); return Math.max(0, ...text.split("\n").map(line => scratch.getTextWidth(line))); };
  const plan: FitPlan = config.sections.includes("details")
    ? planLedgerTable(config.columns, input.rows, config, measure)
    : { pageSize: config.pageSize, orientation: reportOrientation(config), fontSize: 10, widths: [], layout: "table", compact: config.spacing === "compact", warning: null };
  const doc = new jsPDF({ format: plan.pageSize, orientation: plan.orientation, unit: "mm" });
  doc.addFileToVFS("Amiri.ttf", font); doc.addFont("Amiri.ttf", "Report", "normal"); doc.setFont("Report", "normal");
  doc.setProperties({ title: "Purchase Tax Ledger Statement", subject: "Internal purchase VAT register", creator: "Shriah ERP" });
  const tr = (en: string, ar: string) => label(config.language, en, ar);
  // Compact bilingual labels: English and Arabic side by side on one line.
  const tri = (en: string, ar: string) => inlineLabel(config.language, en, ar);
  const rtl = config.language === "ar";
  const report = summarizeStatement(input.rows), t = report.totals;
  const size = { small: 10, medium: 11, large: 12 }[config.fontSize];
  const generated = (input.generatedAt ?? new Date()).toLocaleString("en-GB", { timeZone: "Asia/Riyadh" });
  const period = `${input.from} — ${input.to}`;
  const business = (rtl ? input.seller?.legal_name_ar || input.seller?.legal_name : input.seller?.legal_name) || tr("Business name unavailable", "اسم المنشأة غير متوفر");
  let y = 17;
  const pageWidth = () => doc.internal.pageSize.getWidth();
  const room = (height: number) => { if (y + height > doc.internal.pageSize.getHeight() - 26) { doc.addPage(); y = 25; } };
  const text = (value: string, fontSize = size, color = PRINT.ink) => {
    doc.setFontSize(fontSize); doc.setTextColor(color);
    const lines: string[] = doc.splitTextToSize(value, pageWidth() - 28);
    for (const line of lines) { room(fontSize * 0.4 + 2); const ar = hasArabic(line); doc.text(line, ar || rtl ? pageWidth() - 14 : 14, y, { align: ar || rtl ? "right" : "left" }); y += fontSize * 0.4; } y += 1.5;
  };
  const section = (en: string, ar: string) => { room(20); y += 1; text(tri(en, ar), 13, PRINT.green); };
  // Bilingual header block: English column on the left (LTR), Arabic column on the right (RTL).
  const twoColumn = (left: string[], right: string[], fs = size) => {
    const half = (pageWidth() - 28) / 2 - 6;
    doc.setFontSize(fs); doc.setTextColor(PRINT.ink);
    const L = left.filter(Boolean).flatMap(v => doc.splitTextToSize(v, half) as string[]);
    const R = right.filter(Boolean).flatMap(v => doc.splitTextToSize(v, half) as string[]);
    const n = Math.max(L.length, R.length);
    room(n * fs * 0.4 + 3);
    for (let i = 0; i < n; i++) {
      if (L[i]) doc.text(L[i], 14, y, { align: "left" });
      if (R[i]) doc.text(R[i], pageWidth() - 14, y, { align: "right" });
      y += fs * 0.4;
    }
    y += 1.5;
  };
  // jsPDF shapes Arabic natively, but autoTable's own wrapper can break Arabic words
  // mid-word (shaped glyph widths differ from logical characters). Pre-wrap any cell
  // containing Arabic at real measured word boundaries so words always stay whole.
  // didParseCell runs before column widths resolve, so the planned widths are passed in.
  const shapeCell = (data: { column: { index: number }; cell: { text: string[]; styles: { halign?: string; fontSize?: number; overflow?: string; cellPadding?: number | { left?: number; right?: number } } } }, widths?: number[]) => {
    if (!data.cell.text.some(hasArabic)) return;
    data.cell.styles.halign = "right";
    // autoTable measures unshaped Arabic (wider than the rendered shaped glyphs) and
    // would re-wrap our lines mid-word, so pre-wrapped cells must not be re-wrapped.
    data.cell.styles.overflow = "hidden";
    const w = widths?.[data.column.index];
    if (typeof w !== "number" || w <= 0) return;
    const cp = data.cell.styles.cellPadding;
    const pad = (typeof cp === "number" ? cp * 2 : (cp?.left ?? 1.8) + (cp?.right ?? 1.8)) + 0.6;
    const available = w - pad;
    doc.setFont("Report", "normal"); doc.setFontSize(data.cell.styles.fontSize || size);
    const wrapped: string[] = [];
    for (const line of data.cell.text) {
      let current = "";
      for (const word of line.split(/\s+/).filter(Boolean)) {
        const candidate = current ? `${current} ${word}` : word;
        if (!current || doc.getTextWidth(candidate) <= available) current = candidate;
        else { wrapped.push(current); current = word; }
      }
      if (current) wrapped.push(current);
    }
    data.cell.text = wrapped;
  };
  const table = (head: string[], body: RowInput[], widths?: number[], numeric: number[] = [], tableFont = size, compact = config.spacing === "compact") => {
    const columnStyles: Record<number, { cellWidth?: number; halign?: "right" | "left" }> = {};
    widths?.forEach((w, i) => { columnStyles[i] = { cellWidth: w }; });
    numeric.forEach(i => { columnStyles[i] = { ...columnStyles[i], halign: "right" }; });
    autoTable(doc, { startY: y, margin: { top: 25, left: 14, right: 14, bottom: 26 }, head: [head], body,
      styles: { font: "Report", fontStyle: "normal", fontSize: tableFont, cellPadding: compact ? 1.3 : 1.8, textColor: PRINT.ink, lineColor: PRINT.line, overflow: "linebreak", halign: rtl ? "right" : "left" },
      headStyles: { fillColor: PRINT.green, textColor: "#FFFFFF", fontStyle: "normal" }, alternateRowStyles: { fillColor: PRINT.stripe },
      columnStyles, rowPageBreak: "avoid", pageBreak: body.length <= 6 ? "avoid" : "auto", showHead: "everyPage",
      didParseCell: data => shapeCell(data, widths),
    });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 2;
  };
  const amountHead = [tri("Before VAT (SAR)", "قبل الضريبة (ريال)"), tri("VAT (SAR)", "الضريبة (ريال)"), tri("After VAT (SAR)", "بعد الضريبة (ريال)")];
  const amounts = (v: {net: number; vat: number; gross: number}) => [money(v.net), money(v.vat), money(v.gross)];
  const count = (n: number) => `${n} ${tri("purchases", "مشتريات")}`;
  const on = (s: SectionId) => config.sections.includes(s);
  const shopHeader = (id: string) => {
    const shop = input.shops?.find(s => s.id === id);
    if (config.language === "bi") {
      // Two-column bilingual header: enabled English details left, enabled Arabic details right, paired by field.
      const en = new Map(visibleShopInformation(shop, config.shopInformation, "en").map(f => [f.key, f.text]));
      const ar = new Map(visibleShopInformation(shop, config.shopInformation, "ar").map(f => [f.key, f.text]));
      for (const [key] of SHOP_FIELDS) {
        const e = en.get(key), a = ar.get(key);
        if (!e && !a) continue;
        twoColumn(e ? [e] : [], a ? [a] : [], key === "name" ? 13 : size);
      }
      return;
    }
    for (const field of visibleShopInformation(shop, config.shopInformation, config.language)) text(field.text, field.key === "name" ? 13 : size);
  };
  text(tri("SAUDI PURCHASE VAT LEDGER", "كشف سجل ضريبة المدخلات للمشتريات"), 18, PRINT.green);
  if (input.shopId) shopHeader(input.shopId);
  else if (on("business")) {
    const vat = input.seller?.vat_number || tri("Unavailable", "غير متوفر");
    const address = input.seller ? sellerAddress(input.seller) || input.seller?.additional_address || "" : "";
    if (config.language === "bi") {
      twoColumn(
        [input.seller?.legal_name || "Business name unavailable", `Business VAT Registration: ${vat}`, address ? `Address: ${address}` : ""],
        [input.seller?.legal_name_ar || "", `الرقم الضريبي للمنشأة: ${vat}`, address ? `العنوان: ${address}` : ""],
        12,
      );
    } else {
      text(business, 13); if (!rtl && input.seller?.legal_name_ar) text(input.seller.legal_name_ar, 13);
      text(`${tr("Business VAT Registration", "الرقم الضريبي للمنشأة")}: ${vat}`);
      if (address) text(`${tr("Address", "العنوان")}: ${address}`);
    }
  }
  if (on("period")) {
    text(`${input.shopId ? "" : `${tri("Shop", "المحل")}: ${tri("All shops", "جميع المحلات")} · `}${tri("Period", "الفترة")}: ${period}`);
    text(`${tri("Generated (Riyadh)", "تاريخ الإنشاء (الرياض)")}: ${generated}${config.transactionCount ? ` · ${count(report.rows.length)}` : ""}`, 10, PRINT.muted);
    if (input.supplierId) text(`${tri("Supplier", "المورد")}: ${input.supplier}`, 10, PRINT.muted);
    if (input.purchaser) text(`${tri("Purchaser", "المشتري")}: ${input.purchaser}`, 10, PRINT.muted);
    if (input.search) text(`${tri("Search", "البحث")}: ${input.search}`, 10, PRINT.muted);
  }
  if (on("financial")) {
    section("Financial summary", "الملخص المالي");
    const cards = [
      [tri("Total Purchase Before VAT", "إجمالي الشراء قبل الضريبة"), money(t.net)],
      [tri("Total Recorded Input VAT", "إجمالي ضريبة المدخلات المسجلة"), money(t.vat)],
      [tri("Total Purchase After VAT", "إجمالي الشراء بعد الضريبة"), money(t.gross)],
      [tri("Recoverable Input VAT", "ضريبة المدخلات القابلة للاسترداد"), recoverableVatDisplay(report.rows, config.language)],
    ];
    const perRow = plan.orientation === "landscape" ? 4 : 2;
    const gap = 3, width = (pageWidth() - 28 - gap * (perRow - 1)) / perRow;
    const height = config.language === "bi" ? 24 : 22;
    room(height * Math.ceil(4 / perRow) + 5);
    const top = y;
    cards.forEach(([title, value], i) => {
      const x = 14 + (i % perRow) * (width + gap), cy = top + Math.floor(i / perRow) * (height + gap);
      doc.setFillColor(PRINT.stripe); doc.setDrawColor(PRINT.line); doc.roundedRect(x, cy, width, height, 1, 1, "FD");
      doc.setFontSize(10); doc.setTextColor(PRINT.muted);
      const lines = doc.splitTextToSize(title, width - 8) as string[];
      lines.forEach((line, j) => { const ar = hasArabic(line); doc.text(line, ar ? x + width - 4 : x + 4, cy + 6 + j * 4, { align: ar ? "right" : "left" }); });
      doc.setFontSize(14); doc.setTextColor(PRINT.green); doc.text(value, x + width - 4, cy + height - 5, { align: "right" });
    });
    y = top + Math.ceil(4 / perRow) * (height + gap) + 2;
  }
  if (on("suppliers")) {
    section("Supplier-wise summary", "ملخص الموردين");
    table([tri("Supplier", "المورد"), ...(config.transactionCount ? [tri("Purchases", "المشتريات")] : []), ...amountHead], report.suppliers.map(g => [g.rows[0] ? supplierName(g.rows[0], config.language) : "", ...(config.transactionCount ? [String(g.rows.length)] : []), ...amounts(g)]));
  }
  if (on("details")) {
    section("Detailed transaction register", "سجل المعاملات التفصيلي");
    for (const group of reportGroups(input.rows, config)) {
      if (config.grouping !== "none") { room(35); if (config.grouping === "shop") { if (!input.shopId) shopHeader(group.key); } else text(group.title, 12, PRINT.green); if (config.transactionCount) text(count(group.rows.length));
        if (config.grouping === "supplier") text(`${tri("Supplier VAT", "الرقم الضريبي للمورد")}: ${[...new Set(group.rows.map(r => r.supplier_vat_no || tri("Unavailable", "غير متوفر")))].join(" / ")}`);
      }
      const numeric = config.columns.flatMap((id, j) => ["net", "rate", "vat", "gross", "eligible", "nonRecoverable", "cash", "bank", "due"].includes(id) ? [j] : []);
      if (plan.layout === "table") {
        // Smart auto-fit: measured proportional widths keep every selected column together on one page width.
        table(config.columns.map(id => headerLabel(id, config.language)), group.rows.map(r => config.columns.map(id => columnValue(id, r, config.language))), plan.widths, numeric, plan.fontSize, plan.compact);
      } else {
        // Very wide reports: each transaction stays intact as a compact labeled multi-line block.
        const pairWidth = printableWidth(plan.pageSize, plan.orientation);
        group.rows.forEach((r, index) => {
          const pairs = config.columns.map(id => [headerLabel(id, config.language), columnValue(id, r, config.language)]);
          const chunkRows: RowInput[] = [];
          for (let p = 0; p < pairs.length; p += 2) chunkRows.push([pairs[p][0], pairs[p][1], ...(pairs[p + 1] ?? ["", ""])]);
          room(20);
          autoTable(doc, { startY: y, margin: { top: 25, left: 14, right: 14, bottom: 26 },
            head: [[{ content: `${tri("Transaction", "معاملة")} ${index + 1}`, colSpan: 4, styles: { fillColor: PRINT.green, textColor: "#FFFFFF", fontStyle: "normal", halign: rtl ? "right" : "left" } }]],
            body: chunkRows,
            styles: { font: "Report", fontStyle: "normal", fontSize: plan.fontSize, cellPadding: config.spacing === "compact" ? 1.3 : 1.8, textColor: PRINT.ink, lineColor: PRINT.line, overflow: "linebreak", halign: rtl ? "right" : "left" },
            columnStyles: { 0: { cellWidth: pairWidth * 0.18, textColor: PRINT.muted }, 1: { cellWidth: pairWidth * 0.32 }, 2: { cellWidth: pairWidth * 0.18, textColor: PRINT.muted }, 3: { cellWidth: pairWidth * 0.32 } },
            rowPageBreak: "avoid", pageBreak: "avoid", showHead: "firstPage",
            didParseCell: data => { if (data.section === "body") shapeCell(data, [0.18, 0.32, 0.18, 0.32].map(f => f * pairWidth)); },
          });
          y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 2;
        });
      }
      if (config.subtotals && config.grouping !== "none") { const sub = summarizeStatement(group.rows).totals; section("Group subtotal", "الإجمالي الفرعي للمجموعة"); table(amountHead, [amounts(sub)], undefined, [0, 1, 2]); }
    }
  }
  if (on("treatments")) {
    section("VAT treatment summary", "ملخص المعاملة الضريبية");
    const groups = reportGroups(input.rows, { ...config, grouping: "treatment" });
    table([tri("Recorded category", "الفئة المسجلة"), ...amountHead, tri("Recoverable VAT", "الضريبة القابلة للاسترداد")], groups.map(g => { const totals = summarizeStatement(g.rows).totals; return [g.title, ...amounts(totals), recoverableVatDisplay(g.rows, config.language)]; }), undefined, [1, 2, 3, 4]);
  }
  if (on("reconciliation")) {
    section("Input VAT reconciliation", "تسوية ضريبة المدخلات");
    table([tri("Recorded measure", "المقياس المسجل"), tri("SAR", "ريال")], [
      [tri("Total Recorded Input VAT", "إجمالي ضريبة المدخلات المسجلة"), money(t.vat)],
      [tri("Recoverable Input VAT", "ضريبة المدخلات القابلة للاسترداد"), recoverableVatDisplay(report.rows, config.language)],
      [tri("Non-Recoverable Input VAT", "ضريبة المدخلات غير القابلة للاسترداد"), money(t.nonRecoverable)],
      [tri("Pending Review", "قيد المراجعة"), money(t.pending)],
      [tri("Applicable VAT Adjustments", "تعديلات الضريبة المطبقة"), tri("Not separately tracked", "غير متتبعة بشكل منفصل")],
    ], undefined, [1]);
  }
  if (on("payments")) { section("Payment summary — separate from VAT", "ملخص المدفوعات — منفصل عن الضريبة"); table([tri("Cash paid (SAR)", "المدفوع نقداً (ريال)"), tri("Bank paid (SAR)", "المدفوع بنكياً (ريال)"), tri("Outstanding due (SAR)", "المستحق المتبقي (ريال)")], [[money(t.cash), money(t.bank), money(t.due)]]); }
  if (on("grand")) { section("Grand total", "الإجمالي العام"); table([...(config.transactionCount ? [tri("Purchases", "المشتريات")] : []), ...amountHead], [[...(config.transactionCount ? [String(report.rows.length)] : []), ...amounts(t)]], undefined, config.transactionCount ? [1, 2, 3] : [0, 1, 2]); }
  if (on("footer")) {
    const notes = [
      tr("Internal supporting VAT record. Not an official ZATCA VAT return or certified tax document. Original tax invoices remain required.", "سجل داخلي داعم للضريبة. ليس إقراراً رسمياً لضريبة القيمة المضافة لدى هيئة الزكاة والضريبة والجمارك أو مستنداً ضريبياً معتمداً. تبقى الفواتير الضريبية الأصلية مطلوبة."),
      tr("Imports do not establish customs VAT payment. Returns and credit-note adjustments are not separately tracked. Supplier due is not VAT due; recorded VAT is not automatically deductible or refundable.", "سجلات الاستيراد لا تثبت دفع ضريبة الجمارك. المرتجعات وتعديلات الإشعارات الدائنة غير متتبعة بشكل منفصل. مستحق المورد ليس ضريبة مستحقة؛ والضريبة المسجلة ليست قابلة للخصم أو الاسترداد تلقائياً."),
    ];
    doc.setFontSize(9);
    const lines = notes.flatMap(value => doc.splitTextToSize(value, pageWidth() - 28) as string[]);
    // Keep legal notes together and use the full safe area above the footer rule.
    if (y + lines.length * 4 > doc.internal.pageSize.getHeight() - 23) { doc.addPage(); y = 25; }
    doc.setTextColor(PRINT.muted);
    for (const line of lines) {
      const ar = hasArabic(line);
      doc.text(line, ar || rtl ? pageWidth() - 14 : 14, y, { align: ar || rtl ? "right" : "left" }); y += 4;
    }
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); const w = pageWidth(), h = doc.internal.pageSize.getHeight();
    if (p > 1) { doc.setFontSize(10); doc.setTextColor(PRINT.green); doc.text(tri("Purchase Tax Ledger", "سجل ضريبة المشتريات"), rtl ? w - 14 : 14, 13, { align: rtl ? "right" : "left" }); }
    if (on("footer")) { doc.setDrawColor(PRINT.line); doc.line(14, h - 20, w - 14, h - 20); doc.setFontSize(9); doc.setTextColor(PRINT.muted); doc.text(`${tri("Page", "صفحة")} ${p} / ${pages}`, w - 14, h - 14, { align: "right" }); doc.text(period, 14, h - 14); doc.setFontSize(8); const footerName = doc.splitTextToSize(business, w - 95)[0] as string; doc.text(footerName, hasArabic(footerName) ? w - 80 : 14, h - 8, { align: hasArabic(footerName) ? "right" : "left" }); doc.text(generated, w - 14, h - 8, { align: "right" }); }
  }
  return { blob: doc.output("blob"), name: `Purchase_Tax_Ledger_${input.from}_to_${input.to}.pdf`, doc, plan };
}
