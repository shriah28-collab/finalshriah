import { jsPDF } from "jspdf";
import autoTable, { type RowInput } from "jspdf-autotable";
import fontAsset from "@/assets/purchase-tax-amiri.asset.json";
import type { SharedSeller } from "@/lib/invoice-shared-settings";
import { sellerAddress } from "@/lib/invoice-shared-settings";
import { summarizeStatement, statementMoney as money, treatmentLabel, type LedgerStatementRow } from "./ledger-statement-data";

// PDF-only print palette; never affects application theme or invoice renderers.
const PRINT = { ink: "#182D2A", green: "#205D4C", muted: "#52615D", line: "#CBD5D0", stripe: "#F1F5F3" };
export type LedgerPdfInput = { rows: LedgerStatementRow[]; from: string; to: string; shop: string; supplier: string; purchaser?: string; search?: string; seller?: Partial<SharedSeller> | null; generatedAt?: Date };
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
const nameOf = (r: LedgerStatementRow) => [r.purchaser_companies?.legal_name || r.purchaser_companies?.name || "Supplier not provided", r.purchaser_companies?.arabic_name].filter(Boolean).join("\n");
const eligibility = (r: LedgerStatementRow) => r.recoverable === true ? "Recoverable" : r.recoverable === false ? "Non-recoverable" : "Not Assessed";

export async function buildLedgerStatementPdf(input: LedgerPdfInput) {
  const doc = new jsPDF({ format: "a4", orientation: "portrait", unit: "mm" });
  doc.addFileToVFS("Amiri.ttf", await fontData()); doc.addFont("Amiri.ttf", "Report", "normal"); doc.setFont("Report", "normal");
  doc.setProperties({ title: "Purchase Tax Ledger Statement", subject: "Internal purchase VAT register", creator: "Shriah ERP" });
  const report = summarizeStatement(input.rows), total = report.totals;
  const generated = (input.generatedAt ?? new Date()).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }) + " (Riyadh)";
  const business = input.seller?.legal_name || "Business name not provided";
  const period = `${input.from} to ${input.to}`;
  let y = 17;
  const width = () => doc.internal.pageSize.getWidth() - 28;
  const text = (value: string, size = 10, color = PRINT.ink) => {
    doc.setFontSize(size); doc.setTextColor(color);
    const lines = doc.splitTextToSize(value, width());
    doc.text(lines, 14, y); y += lines.length * size * 0.43 + 2;
  };
  const room = (height: number) => { if (y + height > doc.internal.pageSize.getHeight() - 25) { doc.addPage(); y = 25; } };
  const section = (title: string) => { room(24); y += 4; text(title, 12, PRINT.green); };
  const table = (head: string[], body: RowInput[], extra: Record<string, unknown> = {}) => {
    autoTable(doc, { startY: y, margin: { top: 25, left: 14, right: 14, bottom: 25 }, head: [head], body,
      styles: { font: "Report", fontStyle: "normal", fontSize: 10, cellPadding: 2.2, textColor: PRINT.ink, lineColor: PRINT.line, overflow: "linebreak" },
      headStyles: { fillColor: PRINT.green, textColor: "#FFFFFF", fontStyle: "normal", fontSize: 10 },
      alternateRowStyles: { fillColor: PRINT.stripe }, rowPageBreak: "avoid", showHead: "everyPage", ...extra });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  };
  text("PURCHASE TAX LEDGER STATEMENT", 18, PRINT.green);
  doc.setFontSize(14); doc.text("كشف سجل ضريبة المدخلات للمشتريات", 196, y, { align: "right" }); y += 10;
  text(business, 12);
  if (input.seller?.legal_name_ar) { doc.setFontSize(12); doc.text(input.seller.legal_name_ar, 196, y, { align: "right" }); y += 8; }
  text(`Business VAT Registration: ${input.seller?.vat_number || "Not provided"}`);
  const address = input.seller ? sellerAddress(input.seller) : "";
  if (address || input.seller?.additional_address) text(`Address: ${address || input.seller?.additional_address}`);
  text(`Statement period: ${period}  |  Currency: Saudi Riyal (SAR)`, 10, PRINT.muted);
  section("Statement information");
  table(["Filter", "Active value"], [["Date From / Date To", period], ["Selected Shop", input.shop], ["Selected Supplier", input.supplier], ["Verification", "Verified purchases only"], ...(input.purchaser ? [["Purchaser", input.purchaser]] : []), ...(input.search ? [["Search", input.search]] : []), ["Included Purchases", String(report.rows.length)], ["Generated", generated]]);
  section("Purchase VAT summary / Input VAT reconciliation");
  table(["Recorded measure", "SAR"], [["Total purchase before VAT", money(total.net)], ["Total input VAT recorded", money(total.vat)], ["Total purchase after VAT", money(total.gross)], ["Recoverable input VAT (recorded eligibility)", report.rows.every(r => r.recoverable == null) ? "Not Assessed" : money(total.eligible)], ["Non-recoverable input VAT", money(total.nonRecoverable)], ["Input VAT pending eligibility review", money(total.pending)], ["VAT adjustments", "Not separately tracked"]], { columnStyles: { 1: { halign: "right", cellWidth: 50 } } });
  if (total.net + total.vat !== total.gross) { room(16); text("Recorded totals do not reconcile: review the underlying records; no amounts have been altered.", 10); }
  const treatmentSummary = () => {
    section("VAT Treatment Summary");
    table(["Recorded category", "Before VAT", "VAT", "Eligible VAT", "Adjustments"], report.treatments.map(([label, t]) => [label, money(t.net), money(t.vat), t.assessed ? money(t.eligible) : "Not Assessed", "Not tracked"]), { columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } } });
  };
  const treatmentOnCover = report.treatments.length <= 2 && y < 230;
  if (treatmentOnCover) treatmentSummary();

  // A separate landscape register preserves readable identifiers and amount columns.
  doc.addPage("a4", "landscape"); y = 25;
  if (!treatmentOnCover) treatmentSummary();
  section("Detailed purchase transaction register");
  const multiple = report.suppliers.length > 1;
  for (const group of report.suppliers) {
    const first = group.rows[0]; if (!first) continue;
    room(38);
    if (multiple) { text(nameOf(first), 12, PRINT.green); text(`${group.rows.length} purchases  |  Supplier VAT: ${first.supplier_vat_no || "Not provided"}`, 10); }
    const body: RowInput[] = [];
    for (const r of group.rows) {
      body.push([`${r.entry_date || "Not provided"}\nInvoice date:\n${r.invoice_date || "Not provided"}`, `${r.invoice_no || "Not provided"}`, `${nameOf(r)}\nSupplier VAT: ${r.supplier_vat_no || "Not provided"}`, money(Number(r.net_halalas)), `${Number(r.vat_rate_bp ?? 0) / 100}%`, money(Number(r.vat_halalas)), money(Number(r.gross_halalas))]);
      body.push([{ content: `${treatmentLabel(r)} | Recorded treatment: ${r.vat_treatment} | Classification: ${r.classification || "Unclassified"} | Input VAT: ${eligibility(r)}`, colSpan: 7, styles: { fontSize: 9, textColor: PRINT.muted } }]);
    }
    body.push([multiple ? "Supplier subtotal" : "Total", `${group.rows.length} purchases`, "", money(group.net), "", money(group.vat), money(group.gross)]);
    table(["Purchase / Invoice date", "Tax invoice number", "Supplier / VAT number", "Before VAT\nSAR", "Rate", "VAT\nSAR", "After VAT\nSAR"], body, { styles: { font: "Report", fontStyle: "normal", fontSize: 10, cellPadding: 2.3, overflow: "linebreak", textColor: PRINT.ink }, columnStyles: { 0: { cellWidth: 31 }, 1: { cellWidth: 48 }, 2: { cellWidth: 80 }, 3: { cellWidth: 31, halign: "right" }, 4: { cellWidth: 17, halign: "right" }, 5: { cellWidth: 31, halign: "right" }, 6: { cellWidth: 31, halign: "right" } } });
  }
  if (multiple) { section("Grand Total"); table(["Purchases", "Before VAT (SAR)", "VAT (SAR)", "After VAT (SAR)"], [[String(report.rows.length), money(total.net), money(total.vat), money(total.gross)]]); }
  room(42); section("Supplier payment summary — separate from VAT eligibility");
  table(["Cash paid (SAR)", "Bank paid (SAR)", "Outstanding supplier due (SAR)"], [[money(total.cash), money(total.bank), money(total.due)]], { styles: { font: "Report", fontStyle: "normal", fontSize: 10, cellPadding: 2.2, halign: "right" } });
  const endNote = (value: string, size: number) => { room(doc.splitTextToSize(value, width()).length * size * 0.43 + 2); text(value, size, PRINT.muted); };
  endNote("Import records do not establish whether VAT was paid at customs. Returns and credit-note adjustments are not separately tracked by this register. Supplier due is not VAT due. Recorded input VAT is not automatically deductible or refundable; purchase records alone do not determine VAT payable.", 9);
  endNote("This statement is generated from recorded purchase transactions for internal VAT reconciliation and supporting records. It is not an official ZATCA VAT return or a substitute for original tax invoices.", 10);
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
    doc.setDrawColor(PRINT.line); doc.line(14, h - 20, w - 14, h - 20);
    doc.setFontSize(8.5); doc.setTextColor(PRINT.muted);
    const footerName = doc.splitTextToSize(business, w - 75)[0];
    doc.text(footerName, 14, h - 15); doc.text(`Page ${p} / ${pages}`, w - 14, h - 15, { align: "right" });
    doc.text(`${period}  |  Generated ${generated}`, 14, h - 10);
    if (p > 1) { doc.setFontSize(10); doc.setTextColor(PRINT.green); doc.text("PURCHASE TAX LEDGER STATEMENT", 14, 13); doc.setFontSize(9); doc.text(period, w - 14, 13, { align: "right" }); }
  }
  return { blob: doc.output("blob"), name: `Purchase_Tax_Ledger_${input.from}_to_${input.to}.pdf`, doc };
}