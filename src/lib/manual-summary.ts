// One-sheet summary of all manual pay slips (who is being paid how much) as PDF or Excel.
import { withInlineProbeImg } from "@/lib/capture-fix";
export type SummaryRow = {
  name: string; shop: string; iqama: string; salary: number; ot: number; bonus: number;
  thisDue: number; oldDue: number; deducted: number;
};
const f = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const calc = (r: SummaryRow) => {
  const totalDue = r.thisDue + r.oldDue;
  return { totalDue, still: Math.max(0, Math.round((totalDue - r.deducted) * 100) / 100), cash: Math.round((r.salary + r.ot + r.bonus - r.deducted) * 100) / 100 };
};
const sum = (rows: SummaryRow[]) => rows.reduce((a, r) => { const c = calc(r); return {
  salary: a.salary + r.salary, ot: a.ot + r.ot, bonus: a.bonus + r.bonus, totalDue: a.totalDue + c.totalDue, deducted: a.deducted + r.deducted, still: a.still + c.still, cash: a.cash + c.cash }; },
  { salary: 0, ot: 0, bonus: 0, totalDue: 0, deducted: 0, still: 0, cash: 0 });

const CSS = `
  .sm *{box-sizing:border-box}.sm{font-family:Arial,Helvetica,sans-serif;color:#111;width:297mm}
  .pg{width:297mm;height:210mm;padding:10mm 10mm 8mm;background:#fff;display:flex;flex-direction:column;gap:3mm}
  .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:.4mm solid #111;padding-bottom:2mm}
  .hd b{font-size:16pt}.hd span{font-size:10pt;color:#444}
  table{width:100%;border-collapse:collapse;font-size:8.5pt}
  th{background:#eee;text-align:right;padding:1.6mm 1.8mm;border:.25mm solid #888;font-size:7pt;text-transform:uppercase;letter-spacing:.05em}
  td{padding:0 1.8mm;height:9.5mm;border:.25mm solid #aaa;text-align:right;vertical-align:middle}
  th.l,td.l{text-align:left}
  tr.tot td{background:#eee;font-weight:700;height:8mm}
  .pn{margin-top:auto;font-size:7pt;color:#555;text-align:right}
`;

export function summaryTotals(rows: SummaryRow[]) { return sum(rows); }

export const SUMMARY_PER_PAGE = 14;
export function summaryPagesHtml(rows: SummaryRow[], monthLabel: string, payDate: string) {
  const PER = SUMMARY_PER_PAGE;
  const chunks: SummaryRow[][] = [];
  for (let i = 0; i < rows.length; i += PER) chunks.push(rows.slice(i, i + PER));
  const t = sum(rows);
  const head = `<tr><th class="l" style="width:7mm">#</th><th class="l">Employee</th><th class="l">Shop</th><th class="l">Iqama</th><th>Salary</th><th>Overtime</th><th>Bonus</th><th>Total due</th><th>Deducted</th><th>Still due</th><th>Cash in envelope</th><th style="width:30mm">Signature</th></tr>`;
  const pages = chunks.map((ch, pi) => {
    const body = ch.map((r, i) => { const c = calc(r);
      return `<tr><td class="l">${pi * PER + i + 1}</td><td class="l"><b>${esc(r.name || "-")}</b></td><td class="l">${esc(r.shop || "-")}</td><td class="l">${esc(r.iqama || "-")}</td><td>${f(r.salary)}</td><td>${f(r.ot)}</td><td>${f(r.bonus)}</td><td>${f(c.totalDue)}</td><td>${f(r.deducted)}</td><td>${f(c.still)}</td><td><b>${f(c.cash)}</b></td><td></td></tr>`; }).join("");
    const last = pi === chunks.length - 1;
    const tot = last ? `<tr class="tot"><td class="l" colspan="4">Total · ${rows.length} employees</td><td>${f(t.salary)}</td><td>${f(t.ot)}</td><td>${f(t.bonus)}</td><td>${f(t.totalDue)}</td><td>${f(t.deducted)}</td><td>${f(t.still)}</td><td>${f(t.cash)}</td><td></td></tr>` : "";
    return `<section class="pg"><div class="hd"><b>ShRiAh Group — Pay summary</b><span>${esc(monthLabel)} · Pay date ${esc(payDate)}</span></div><table>${head}${body}${tot}</table><div class="pn">Page ${pi + 1} / ${chunks.length}</div></section>`;
  });
  return `<style>${CSS}</style>` + pages.join("");
}

export async function manualSummaryPdf(rows: SummaryRow[], monthLabel: string, payDate: string, fileName: string) {
  if (!rows.length) return;
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const host = document.createElement("div");
  host.className = "sm";
  host.style.cssText = "position:fixed;left:-10000px;top:0;background:#fff";
  host.innerHTML = summaryPagesHtml(rows, monthLabel, payDate);
  document.body.appendChild(host);
  try {
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const els = Array.from(host.querySelectorAll<HTMLElement>(".pg"));
    for (let i = 0; i < els.length; i++) {
      const canvas = await withInlineProbeImg(() => html2canvas(els[i], { scale: 2.5, backgroundColor: "#ffffff", onclone: (d) => { d.querySelectorAll("style,link[rel=stylesheet]").forEach((s) => { if (!s.closest(".sm,.slipwrap")) s.remove(); }); } }));
      if (i > 0) doc.addPage("a4", "landscape");
      doc.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, 297, 210);
    }
    const blob = doc.output("blob");
    const file = new File([blob], fileName, { type: "application/pdf" });
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || !!(window as any).Capacitor?.isNativePlatform?.();
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (mobile && nav.share && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: "Pay summary" }); return; } catch (e: any) { if (e?.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  } finally { host.remove(); }
}

export async function manualSummaryXlsx(rows: SummaryRow[], monthLabel: string, fileName: string) {
  if (!rows.length) return;
  const XLSX = await import("xlsx");
  const data = rows.map((r, i) => { const c = calc(r); return {
    "#": i + 1, Employee: r.name, Shop: r.shop, Iqama: r.iqama, Salary: r.salary, Overtime: r.ot, Bonus: r.bonus,
    "This month due": r.thisDue, "Old due": r.oldDue, "Total due": c.totalDue, Deducted: r.deducted, "Still due": c.still, "Cash in envelope": c.cash }; });
  const t = sum(rows);
  data.push({ "#": "" as any, Employee: `TOTAL (${rows.length})`, Shop: "", Iqama: "", Salary: t.salary, Overtime: t.ot, Bonus: t.bonus,
    "This month due": rows.reduce((a, r) => a + r.thisDue, 0), "Old due": rows.reduce((a, r) => a + r.oldDue, 0), "Total due": t.totalDue, Deducted: t.deducted, "Still due": t.still, "Cash in envelope": t.cash });
  const ws = XLSX.utils.json_to_sheet(data); const wb = XLSX.utils.book_new();
  ws["!cols"] = [{ wch: 4 }, { wch: 24 }, { wch: 18 }, { wch: 14 }, ...Array(9).fill({ wch: 14 })];
  XLSX.utils.book_append_sheet(wb, ws, monthLabel.slice(0, 31));
  XLSX.writeFile(wb, fileName);
}
