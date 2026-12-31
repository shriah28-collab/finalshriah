// Ahsan Account — PDF export (A4 portrait).
// Pages are drawn on a canvas and placed in the PDF as pictures, because jsPDF's built-in fonts have no Bengali
// (and cannot shape Bengali/Arabic letters). The canvas uses the phone's own fonts, so Bengali notes, names and
// categories show correctly. Text in the PDF is therefore not selectable.

import { jsPDF } from "jspdf";
import { riyadhToday } from "@/lib/riyadh-time";
import { savePdfBlob } from "@/lib/company-transactions-pdf";
import type { AppShareData } from "@/lib/native-share";

export type AhsanPdfRow = {
  txn_date: string;
  txn_type: "income" | "expense";
  category: string;
  party: string;
  amount: number;
  notes: string | null;
};

const money = (n: number) =>
  (Number(n) || 0).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const W = 1240; // A4 at 150 dpi
const H = 1754;
const M = 60;
const FONT =
  '"Noto Sans Bengali","Noto Sans Arabic","Noto Sans",Roboto,"Segoe UI",Arial,sans-serif';

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxLines: number,
): string[] {
  const out: string[] = [];
  const paragraphs = String(text ?? "").split(/\r?\n/);
  for (const para of paragraphs) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxW) {
        line = test;
        continue;
      }
      if (line) out.push(line);
      line = "";
      let chunk = "";
      for (const ch of Array.from(word)) {
        if (ctx.measureText(chunk + ch).width > maxW && chunk) {
          out.push(chunk);
          chunk = ch;
        } else chunk += ch;
      }
      line = chunk;
    }
    out.push(line);
  }
  if (out.length > maxLines) {
    const kept = out.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/\s+\S*$/, "")}…`;
    return kept;
  }
  return out.length ? out : [""];
}

type Col = { w: number; align?: "left" | "right" };

export async function exportAhsanAccountPdf(opts: {
  rows: AhsanPdfRow[];
  from: string;
  to: string;
  parties: { label: string; income: number; expense: number }[];
}) {
  const { rows, from, to, parties } = opts;
  const pages: HTMLCanvasElement[] = [];
  let canvas!: HTMLCanvasElement;
  let ctx!: CanvasRenderingContext2D;
  let y = 0;

  const newPage = () => {
    canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext("2d");
    if (!c) throw new Error("Canvas is not available");
    ctx = c;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = "alphabetic";
    pages.push(canvas);
    y = M;
  };
  const font = (px: number, bold = false) => {
    ctx.font = `${bold ? "700 " : "400 "}${px}px ${FONT}`;
  };
  const text = (t: string, x: number, yy: number, align: "left" | "right" = "left") => {
    ctx.textAlign = align;
    ctx.fillText(t, x, yy);
  };

  /** One table row; returns false when it did not fit on the page. */
  const rowHeight = (cells: string[], cols: Col[], px: number, maxLines: number) => {
    font(px);
    let lines = 1;
    cells.forEach((c, i) => {
      lines = Math.max(lines, wrapText(ctx, c, cols[i].w - 20, maxLines).length);
    });
    return lines * (px + 8) + 18;
  };
  const drawRow = (
    cells: string[],
    cols: Col[],
    px: number,
    maxLines: number,
    style: { bg?: string; color: string; bold?: boolean },
  ) => {
    const h = rowHeight(cells, cols, px, maxLines);
    if (style.bg) {
      ctx.fillStyle = style.bg;
      ctx.fillRect(M, y, W - 2 * M, h);
    }
    ctx.fillStyle = style.color;
    font(px, style.bold);
    let x = M;
    cells.forEach((c, i) => {
      const lines = wrapText(ctx, c, cols[i].w - 20, maxLines);
      lines.forEach((ln, k) => {
        const ty = y + 9 + (k + 1) * (px + 8) - 6;
        if (cols[i].align === "right") text(ln, x + cols[i].w - 10, ty, "right");
        else text(ln, x + 10, ty);
      });
      x += cols[i].w;
    });
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(M, y + h);
    ctx.lineTo(W - M, y + h);
    ctx.stroke();
    y += h;
  };

  const table = (
    title: string | null,
    head: string[],
    headColor: string,
    cols: Col[],
    body: { cells: string[]; color?: string }[],
    maxLines: number,
  ) => {
    const headH = rowHeight(head, cols, 21, 2);
    const first = body[0] ? rowHeight(body[0].cells, cols, 21, maxLines) : 0;
    if (y + (title ? 48 : 0) + headH + first > H - M - 40) newPage();
    if (title) {
      ctx.fillStyle = "#0f172a";
      font(26, true);
      text(title, M, y + 26);
      y += 44;
    }
    drawRow(head, cols, 21, 2, { bg: headColor, color: "#ffffff", bold: true });
    body.forEach((r, i) => {
      const h = rowHeight(r.cells, cols, 21, maxLines);
      if (y + h > H - M - 40) {
        newPage();
        drawRow(head, cols, 21, 2, { bg: headColor, color: "#ffffff", bold: true });
      }
      drawRow(r.cells, cols, 21, maxLines, {
        bg: i % 2 ? "#f1f5f9" : undefined,
        color: r.color ?? "#0f172a",
      });
    });
    y += 30;
  };

  newPage();
  ctx.fillStyle = "#0f172a";
  font(40, true);
  text("Ahsan Account", M, y + 38);
  ctx.fillStyle = "#64748b";
  font(22);
  text(`Generated: ${riyadhToday()}`, W - M, y + 36, "right");
  y += 62;
  ctx.strokeStyle = "#b4b4b4";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(M, y);
  ctx.lineTo(W - M, y);
  ctx.stroke();
  y += 24;
  ctx.fillStyle = "#0f172a";
  font(26, true);
  text(`Period: ${from} to ${to}`, M, y + 26);
  y += 56;

  const income = rows
    .filter((r) => r.txn_type === "income")
    .reduce((s, r) => s + Number(r.amount), 0);
  const expense = rows
    .filter((r) => r.txn_type === "expense")
    .reduce((s, r) => s + Number(r.amount), 0);

  const third = (W - 2 * M) / 3;
  table(
    null,
    ["Income", "Expense", "Net"],
    "#14b8a6",
    [{ w: third }, { w: third }, { w: third }],
    [{ cells: [money(income), money(expense), money(income - expense)] }],
    1,
  );

  const ordered = [...rows].sort((a, b) => a.txn_date.localeCompare(b.txn_date));
  table(
    "Entries",
    ["Date", "Type", "Category", "Shop / Employee", "Note", "Amount (SAR)"],
    "#0f172a",
    [{ w: 150 }, { w: 125 }, { w: 190 }, { w: 210 }, { w: 285 }, { w: 160, align: "right" }],
    ordered.length
      ? ordered.map((r) => ({
          cells: [
            r.txn_date,
            r.txn_type === "income" ? "Money in" : "Spend",
            r.category || "-",
            r.party || "-",
            r.notes ?? "",
            (r.txn_type === "income" ? "" : "-") + money(r.amount),
          ],
          color: r.txn_type === "income" ? "#15803d" : "#b91c1c",
        }))
      : [{ cells: ["No entries in this period", "", "", "", "", ""] }],
    4,
  );

  if (parties.length) {
    table(
      "By shop / employee",
      ["Shop / Employee", "Income (SAR)", "Expense (SAR)", "Total (SAR)"],
      "#14b8a6",
      [
        { w: 460 },
        { w: 220, align: "right" },
        { w: 220, align: "right" },
        { w: 220, align: "right" },
      ],
      parties.map((x) => ({
        cells: [x.label, money(x.income), money(x.expense), money(x.income - x.expense)],
      })),
      2,
    );
  }

  // Page numbers, then the PDF: one full-page picture per page.
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  pages.forEach((cv, i) => {
    const c = cv.getContext("2d");
    if (c) {
      c.fillStyle = "#64748b";
      c.font = `400 20px ${FONT}`;
      c.textAlign = "right";
      c.fillText(`Page ${i + 1} / ${pages.length}`, W - M, H - 30);
    }
    if (i > 0) doc.addPage();
    doc.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, pw, ph);
  });

  const name = `ahsan-account-${from}-to-${to}.pdf`;
  const blob = doc.output("blob");
  // The Android app's WebView cannot download files: there the PDF goes to the Android app
  // chooser (Drive / WhatsApp / any app). In a normal browser it downloads as before.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const inApp = !!(window as any).Capacitor?.isNativePlatform?.();
  if (!inApp) {
    savePdfBlob(blob, name);
    return;
  }
  // An old APK without the share plugin has no navigator.share at all.
  if (typeof navigator.share !== "function") throw new Error("Update the app to share files.");
  const data: AppShareData = {
    files: [new File([blob], name, { type: "application/pdf" })],
    text: "Ahsan Account",
    chooser: true,
  };
  try {
    await navigator.share(data);
  } catch (e) {
    if ((e as DOMException)?.name !== "AbortError") throw e;
  }
}
