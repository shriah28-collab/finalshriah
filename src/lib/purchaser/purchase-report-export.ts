// Purchase Reports — PDF (A4) and Excel exports built from the exact rows shown on screen (amounts in integer halalas).
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { formatSAR } from "@/lib/purchaser/money";

type Cell = string | number;
type Sheet = { head: string[]; body: Cell[][]; moneyCol: number; dateCol?: number };
export type ReportDoc = Sheet & { title: string; type: string; shop: string; period: string; from: string; to: string; total: number; count: number; details?: Sheet };

const BRAND = "ShRiAh Group · Purchaser Management";
const fileBase = (d: ReportDoc) => `${d.title} ${d.shop} ${d.from}${d.to !== d.from ? `_${d.to}` : ""}`.replace(/[\\/:*?"<>|—]+/g, " ").replace(/\s+/g, "_");
const gen = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short" }).format(new Date());

export function buildReportPdf(d: ReportDoc) {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text(BRAND, 40, 42);
  doc.setFontSize(12); doc.text(d.title, 40, 62);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text(`Generated: ${gen()} (Asia/Riyadh)`, W - 40, 42, { align: "right" });
  doc.text(`Report type: ${d.type}   ·   Shop: ${d.shop}   ·   Period: ${d.period}`, 40, 78);
  autoTable(doc, { startY: 88, theme: "grid", styles: { fontSize: 10, cellPadding: 5 }, columnStyles: { 0: { fontStyle: "bold", cellWidth: 200 }, 1: { halign: "right" } }, margin: { left: 40, right: 40 },
    body: [["Total Valid Purchase", formatSAR(d.total)], ["Eligible purchase entries", String(d.count)]] });
  const table = (s: Sheet, title?: string) => {
    let y = (doc as any).lastAutoTable.finalY + 18;
    if (title) { if (y > H - 80) { doc.addPage(); y = 50; } doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text(title, 40, y); y += 8; }
    const sum = s.body.reduce((a, r) => a + Number(r[s.moneyCol] || 0), 0);
    autoTable(doc, {
      startY: y, head: [s.head], showHead: "everyPage", rowPageBreak: "avoid", margin: { left: 40, right: 40, top: 40, bottom: 40 },
      body: s.body.length ? s.body.map((r) => r.map((c, i) => (i === s.moneyCol ? formatSAR(Number(c)) : String(c)))) : [[{ content: "No records for this report.", colSpan: s.head.length, styles: { halign: "center" } } as any]],
      foot: s.body.length ? [s.head.map((_, i) => (i === 0 ? "Grand Total" : i === s.moneyCol ? formatSAR(sum) : ""))] : undefined, showFoot: "lastPage",
      styles: { fontSize: 9, cellPadding: 4, overflow: "linebreak" }, headStyles: { fillColor: [30, 41, 59], textColor: 255 }, footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: "bold" },
      columnStyles: { [s.moneyCol]: { halign: "right" } },
    });
  };
  table(d);
  if (d.details && d.details.body.length) table(d.details, "Purchase entries");
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) { doc.setPage(p); doc.setFontSize(8); doc.setTextColor(120); doc.text(`${d.title} · ${d.shop} · ${d.period} · Amounts in SAR`, 40, H - 20); doc.text(`Page ${p} of ${n}`, W - 40, H - 20, { align: "right" }); doc.setTextColor(0); }
  return { blob: doc.output("blob"), name: `${fileBase(d)}.pdf` };
}

function sheetOf(d: ReportDoc, s: Sheet, withHeader: boolean) {
  const top: Cell[][] = withHeader ? [[d.title], ["Shop", d.shop], ["Period", d.period], ["Total Valid Purchase (SAR)", d.total / 100], ["Generated", gen()], []] : [];
  const start = top.length;
  const rows = s.body.map((r) => r.map((c, i) => (i === s.moneyCol ? Number(c) / 100 : i === s.dateCol ? new Date(String(c) + "T00:00:00Z") : c)));
  const sum = s.body.reduce((a, r) => a + Number(r[s.moneyCol] || 0), 0) / 100;
  const ws = XLSX.utils.aoa_to_sheet([...top, s.head, ...rows, s.head.map((_, i) => (i === 0 ? "Grand Total" : i === s.moneyCol ? sum : ""))] as any[][], { cellDates: true });
  const fmt = "#,##0.00";
  for (let r = start + 1; r <= start + rows.length + 1; r++) {
    const m = ws[XLSX.utils.encode_cell({ r, c: s.moneyCol })]; if (m) m.z = fmt;
    if (s.dateCol !== undefined && r <= start + rows.length) { const dc = ws[XLSX.utils.encode_cell({ r, c: s.dateCol })]; if (dc) dc.z = "yyyy-mm-dd"; }
  }
  if (withHeader) { const t = ws[XLSX.utils.encode_cell({ r: 3, c: 1 })]; if (t) t.z = fmt; }
  ws["!cols"] = s.head.map((h, i) => ({ wch: Math.min(40, Math.max(h.length + 2, ...s.body.map((r) => String(r[i] ?? "").length + 2), i === s.moneyCol ? 14 : 8)) }));
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: start, c: 0 }, e: { r: start + rows.length, c: s.head.length - 1 } }) };
  return ws;
}

export function buildReportXlsx(d: ReportDoc) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheetOf(d, d, true), d.details ? "Summary" : "Report");
  if (d.details) XLSX.utils.book_append_sheet(wb, sheetOf(d, d.details, false), "Details");
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return { blob: new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), name: `${fileBase(d)}.xlsx` };
}

/** Phone: system share sheet (Save to Files / send); otherwise a normal download. */
export async function deliver(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type });
  const touch = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  if (touch && (navigator as any).canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if ((e as DOMException).name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
