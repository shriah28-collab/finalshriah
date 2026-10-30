import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
export type PdfInput = {
  title: string; subtitle: string; filters: string[]; summary: [string, string][]; status?: string;
  head: string[]; body: (string | number)[][]; rightCols?: number[]; fileName: string;
};

export function buildTaxPdf(i: PdfInput): Blob {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const gen = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short" }).format(new Date());
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text("ShRiAh Group · Purchase Tax Management", 40, 42);
  doc.setFontSize(12); doc.text(i.title, 40, 62);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text(`Generated: ${gen} (Asia/Riyadh)`, W - 40, 42, { align: "right" });
  let y = 78;
  for (const line of doc.splitTextToSize(i.subtitle, W - 80) as string[]) { doc.text(line, 40, y); y += 12; }
  if (i.filters.length) { for (const line of doc.splitTextToSize(`Filters: ${i.filters.join(" · ")}`, W - 80) as string[]) { doc.text(line, 40, y); y += 12; } }
  if (i.status) {
    doc.setFont("helvetica", "bold"); doc.setTextColor(i.status.startsWith("Verified") ? 21 : 180, i.status.startsWith("Verified") ? 128 : 83, i.status.startsWith("Verified") ? 61 : 9);
    doc.text(`Statement status: ${i.status}`, 40, y + 2); doc.setTextColor(0); doc.setFont("helvetica", "normal"); y += 14;
  }
  autoTable(doc, { startY: y + 4, body: i.summary, theme: "grid", styles: { fontSize: 9, cellPadding: 4 }, columnStyles: { 0: { fontStyle: "bold", cellWidth: 200 }, 1: { halign: "right" } }, margin: { left: 40, right: 40 } });
  const right: Record<number, any> = {}; for (const c of i.rightCols ?? []) right[c] = { halign: "right" };
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 14, head: [i.head], body: i.body.length ? i.body : [[{ content: "No records for these filters.", colSpan: i.head.length, styles: { halign: "center" } } as any]],
    showHead: "everyPage", rowPageBreak: "avoid", styles: { fontSize: 8, cellPadding: 3, overflow: "linebreak" },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 }, columnStyles: right, margin: { left: 40, right: 40, bottom: 40, top: 40 },
  });
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) { doc.setPage(p); doc.setFontSize(8); doc.setTextColor(120); doc.text(`${i.title} · All amounts in SAR`, 40, H - 20); doc.text(`Page ${p} of ${n}`, W - 40, H - 20, { align: "right" }); doc.setTextColor(0); }
  return doc.output("blob");
}

export const safeName = (s: string) => s.replace(/[^\w\-]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");

/** Draws the statement as readable PNG pages (about 22 rows per image) for image sharing. */
export async function statementImages(i: PdfInput, owner: string, range: string, base: string): Promise<File[]> {
  const per = 22, pages = Math.max(1, Math.ceil(i.body.length / per)), files: File[] = [];
  const W = 1080, rowH = 64;
  for (let p = 0; p < pages; p++) {
    const rows = i.body.slice(p * per, p * per + per);
    const sumH = p === 0 ? i.summary.length * 40 + 20 : 0;
    const H = 260 + sumH + (rows.length + 1) * rowH + 80;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"); if (!g) throw new Error("Unable to prepare statement image."); g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#1e293b"; g.fillRect(0, 0, W, 150);
    g.fillStyle = "#ffffff"; g.font = "bold 40px sans-serif"; g.fillText(i.title, 40, 64);
    g.font = "26px sans-serif"; g.fillText(`${owner} · ${range}`.slice(0, 70), 40, 110);
    let y = 200;
    g.fillStyle = "#0f172a";
    if (i.status) { g.font = "bold 26px sans-serif"; g.fillStyle = i.status.startsWith("Verified") ? "#15803d" : "#b45309"; g.fillText(i.status, 40, y); y += 40; g.fillStyle = "#0f172a"; }
    if (p === 0) for (const [k, v] of i.summary) { g.font = "26px sans-serif"; g.fillText(k, 40, y); g.font = "bold 26px sans-serif"; g.textAlign = "right"; g.fillText(v, W - 40, y); g.textAlign = "left"; y += 40; }
    y += 10; g.fillStyle = "#e2e8f0"; g.fillRect(30, y, W - 60, 2); y += 40;
    for (const r of rows) {
      const cells = r.map(String);
      g.fillStyle = "#0f172a"; g.font = "bold 24px sans-serif"; g.fillText(`${cells[1] ?? ""} · ${cells[2] ?? ""}`.slice(0, 48), 40, y);
      g.textAlign = "right"; g.fillText(cells.filter((x) => x.startsWith("SAR")).join(" / ") || "", W - 40, y); g.textAlign = "left";
      g.font = "20px sans-serif"; g.fillStyle = "#64748b"; g.fillText(`${cells[0] ?? ""} · ${cells.slice(3).filter((x) => x && !x.startsWith("SAR")).join(" · ")}`.slice(0, 80), 40, y + 26);
      y += rowH;
    }
    g.font = "20px sans-serif"; g.fillStyle = "#94a3b8"; g.fillText(`Page ${p + 1} of ${pages} · amounts in SAR`, 40, H - 30);
    const b: Blob = await new Promise((res, reject) => c.toBlob((x) => x ? res(x) : reject(new Error("Unable to prepare statement image.")), "image/png"));
    files.push(new File([b], `${base}_page${p + 1}.png`, { type: "image/png" }));
  }
  return files;
}
