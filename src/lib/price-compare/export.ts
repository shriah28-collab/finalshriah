// Price Compare — export helpers (independent module).
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import type { PCHistoryRow, PCSummary, PCSupplierRow } from "./queries";
import { riyadhToday } from "@/lib/riyadh-time";
import { riyadhDateOf, riyadhTimeOf } from "@/lib/riyadh-time";

export function exportPriceCompareExcel(
  productName: string,
  history: PCHistoryRow[],
  suppliers: PCSupplierRow[],
  pcs?: number | null,
) {
  const perPc = (n: number) => (pcs ? Number((n / pcs).toFixed(2)) : "");
  const wb = XLSX.utils.book_new();
  const historySheet = XLSX.utils.json_to_sheet(
    history.map((r) => ({
      Date: r.record_date,
      Market: r.market_name ?? "—",
      Company: r.supplier_name ?? "—",
      "Purchase /ctn": r.purchase_price,
      "Purchase /pc": perPc(r.purchase_price),
      Selling: r.selling_price ?? "",
      Offer: r.offer_price ?? "",
      "Previous Purchase": r.prev,
      "Δ SAR": r.delta,
      "Δ %": Number(r.deltaPct.toFixed(2)),
      Notes: r.notes ?? "",
    })),
  );
  const supplierSheet = XLSX.utils.json_to_sheet(
    suppliers.map((s) => ({
      Company: s.supplier,
      "Last Price /ctn": s.last,
      "Last Price /pc": perPc(s.last),
      "Lowest Price": s.lowest,
      "Highest Price": s.highest,
      "Average Price": Number(s.average.toFixed(2)),
      Records: s.count,
      "Last Date": s.lastDate,
    })),
  );
  XLSX.utils.book_append_sheet(wb, historySheet, "History");
  XLSX.utils.book_append_sheet(wb, supplierSheet, "Companies");
  const safe = productName.replace(/[^\p{L}\p{N}\p{M}_-]+/gu, "_").slice(0, 40);
  XLSX.writeFile(wb, `price-compare-${safe}-${riyadhToday()}.xlsx`);
}

export function exportPriceComparePDF(
  productName: string,
  summary: PCSummary,
  history: PCHistoryRow[],
  suppliers: PCSupplierRow[],
  pcs?: number | null,
) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  // jsPDF's built-in fonts cannot shape Bengali or Arabic. Only rasterise
  // unsupported labels; keep amounts and Latin text searchable.
  function label(text: string, x: number, baseline: number, width: number, center = false) {
    if (/^[\x20-\xff]+$/.test(text)) {
      const size = Math.min(10, 10 * width / Math.max(1, doc.getTextWidth(text)));
      doc.setFontSize(size);
      doc.text(text, x, baseline, { align: center ? "center" : "left" });
      doc.setFontSize(10);
      return;
    }
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const font = '40px "Noto Sans Bengali", "Noto Sans Arabic", sans-serif';
    ctx.font = font;
    canvas.width = Math.ceil(Math.min(width * 4, ctx.measureText(text).width + 8));
    canvas.height = 60;
    ctx.font = font;
    ctx.fillText(text, 2, 43, canvas.width - 4);
    const w = canvas.width / 4;
    doc.addImage(canvas, "PNG", center ? x - w / 2 : x, baseline - 11, w, 15);
  }
  doc.setFontSize(14);
  doc.text("Price Compare Report", pageW / 2, 40, { align: "center" });
  doc.setFontSize(10);
  label(productName, pageW / 2, 58, pageW - 80, true);
  doc.text(`Generated: ${riyadhDateOf()} ${riyadhTimeOf()} (Riyadh)`, pageW / 2, 72, { align: "center" });

  let y = 100;
  doc.setFont("helvetica", "bold");
  doc.text("Summary", 40, y);
  doc.setFont("helvetica", "normal");
  y += 16;
  const s = summary;
  const pcTxt = (n: number) => (pcs && n ? ` (pc ${(n / pcs).toFixed(2)})` : "");
  const lines = [
    `Prices per carton${pcs ? ` · ${pcs} pcs/ctn` : ""}`,
    `Current: SAR ${s.currentPurchase.toFixed(2)}   Last: SAR ${s.lastPurchase.toFixed(2)}`,
    `Lowest: SAR ${s.lowest.toFixed(2)}${pcTxt(s.lowest)}   Highest: SAR ${s.highest.toFixed(2)}${pcTxt(s.highest)}   Avg: SAR ${s.average.toFixed(2)}`,
    `Records: ${s.totalRecords}   Current Sell: ${s.currentSell ? "SAR " + s.currentSell.toFixed(2) : "—"}   Offer: SAR ${s.currentOffer.toFixed(2)}`,
  ];
  for (const l of lines) { doc.text(l, 40, y); y += 14; }

  y += 6;
  doc.setFont("helvetica", "bold");
  doc.text("Price Records", 40, y); y += 14;
  const headers = ["Date", "Market", "Company", "Purch/ctn", "Per pc", "Sell", "Offer", "Change"];
  const cols = [40, 110, 200, 290, 345, 395, 440, 485];
  headers.forEach((h, i) => doc.text(h, cols[i], y));
  doc.setFont("helvetica", "normal");
  y += 12;
  for (const r of history) {
    if (y > 780) { doc.addPage(); y = 60; headers.forEach((h, i) => doc.text(h, cols[i], y)); y += 16; }
    doc.text(r.record_date, cols[0], y);
    label(r.market_name ?? "-", cols[1], y, 86);
    label(r.supplier_name ?? "-", cols[2], y, 86);
    doc.text(r.purchase_price.toFixed(2), cols[3], y);
    doc.text(pcs ? (r.purchase_price / pcs).toFixed(2) : "—", cols[4], y);
    doc.text(r.selling_price != null ? r.selling_price.toFixed(2) : "—", cols[5], y);
    doc.text(r.offer_price != null ? r.offer_price.toFixed(2) : "—", cols[6], y);
    doc.text(`${r.delta.toFixed(2)}`, cols[7], y);
    y += 16;
  }

  y += 10;
  if (y > 740) { doc.addPage(); y = 60; }
  doc.setFont("helvetica", "bold");
  doc.text("Companies (sorted by lowest price)", 40, y); y += 14;
  const sh = ["Company", "Last", "Low", "High", "Avg", "Records", "Last Date"];
  const sc = [40, 200, 250, 300, 350, 400, 460];
  sh.forEach((h, i) => doc.text(h, sc[i], y));
  doc.setFont("helvetica", "normal");
  y += 12;
  for (const r of suppliers) {
    if (y > 780) { doc.addPage(); y = 60; sh.forEach((h, i) => doc.text(h, sc[i], y)); y += 16; }
    label(r.supplier, sc[0], y, 156);
    doc.text(r.last.toFixed(2), sc[1], y);
    doc.text(r.lowest.toFixed(2), sc[2], y);
    doc.text(r.highest.toFixed(2), sc[3], y);
    doc.text(r.average.toFixed(2), sc[4], y);
    doc.text(String(r.count), sc[5], y);
    doc.text(r.lastDate, sc[6], y);
    y += 16;
  }

  const safe = productName.replace(/[^\p{L}\p{N}\p{M}_-]+/gu, "_").slice(0, 40);
  doc.save(`price-compare-${safe}-${riyadhToday()}.pdf`);
}

export function sharePriceCompareWhatsApp(productName: string, summary: PCSummary, suppliers: PCSupplierRow[]) {
  const s = summary;
  const top = suppliers.slice(0, 5)
    .map((r, i) => `${i + 1}. ${r.supplier} — SAR ${r.lowest.toFixed(2)} (avg ${r.average.toFixed(2)})`)
    .join("\n");
  const text = [
    `*Price Compare — ${productName}*`,
    `Current: SAR ${s.currentPurchase.toFixed(2)}  •  Last: SAR ${s.lastPurchase.toFixed(2)}`,
    `Low: SAR ${s.lowest.toFixed(2)}  •  High: SAR ${s.highest.toFixed(2)}  •  Avg: SAR ${s.average.toFixed(2)}`,
    `Records: ${s.totalRecords}`,
    "",
    "*Best Companies:*",
    top || "(no data)",
  ].join("\n");
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
}
