// Company Transactions — full detail PDF export.
// A4 portrait, one row per stored transaction, sorted oldest → newest.

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { supabase } from "@/integrations/supabase/client";
import { riyadhToday } from "@/lib/riyadh-time";
import { fetchAllRows } from "@/lib/fetch-all-rows";

const APP_NAME = "ShRiAh Group";
const BRANCH_NAME = "Head Office";

const money = (n: number) =>
  (Number(n) || 0).toLocaleString("en", {
    style: "currency",
    currency: "SAR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export type CompanyTxnReportResult = {
  blob: Blob;
  fileName: string;
  empty: boolean;
  count: number;
};

type Row = {
  id: string;
  txn_date: string;
  txn_type: "income" | "expense";
  category: string;
  amount: number;
  notes: string | null;
  attachment_url: string | null;
  created_by: string | null;
  created_at: string;
};

export type CompanyDateFilter = { from?: string; to?: string; label?: string };

async function fetchAll(
  filter?: CompanyDateFilter,
): Promise<{ rows: Row[]; users: Map<string, string> }> {
  const { data, error } = await fetchAllRows(() => {
    let q: any = (supabase as any)
      .from("company_transactions")
      .select("*")
      .eq("is_deleted", false);
    if (filter?.from) q = q.gte("txn_date", filter.from);
    if (filter?.to) q = q.lte("txn_date", filter.to);
    return q
      .order("txn_date", { ascending: true })
      .order("created_at", { ascending: true });
  });
  if (error) throw error;
  const rows = (data ?? []) as Row[];

  const ids = Array.from(new Set(rows.map((r) => r.created_by).filter(Boolean))) as string[];
  const users = new Map<string, string>();
  if (ids.length) {
    const { data: profs } = await (supabase as any)
      .from("profiles")
      .select("id,name,email")
      .in("id", ids);
    for (const p of (profs ?? []) as any[]) {
      users.set(p.id, p.name || p.email || "—");
    }
  }
  return { rows, users };
}

function drawHeader(doc: jsPDF, generatedAt: string) {
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(APP_NAME, 40, 40);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`Branch: ${BRANCH_NAME}`, 40, 56);
  doc.text(`Generated: ${generatedAt}`, pageW - 40, 40, { align: "right" });
  doc.setDrawColor(180);
  doc.setLineWidth(0.5);
  doc.line(40, 66, pageW - 40, 66);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Company Transaction Details Report", 40, 88);
  doc.setFont("helvetica", "normal");
}

export async function buildCompanyTransactionsPdf(
  filter?: CompanyDateFilter,
): Promise<CompanyTxnReportResult> {
  const { rows, users } = await fetchAll(filter);
  const generatedAt = new Date().toLocaleString();

  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  drawHeader(doc, generatedAt);

  if (rows.length === 0) {
    doc.setFontSize(12);
    doc.text("No data available.", pageW / 2, 140, { align: "center" });
  } else {
    const body = rows.map((r, i) => {
      const t = new Date(r.created_at);
      const time = isNaN(t.getTime())
        ? ""
        : t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const user = r.created_by ? users.get(r.created_by) ?? "—" : "—";
      const note = r.notes ?? "";
      return [
        String(i + 1),
        r.txn_date,
        time,
        r.txn_type.toUpperCase(),
        r.category ?? "—",
        note,
        user,
        r.txn_type === "income" ? money(Number(r.amount)) : "",
        r.txn_type === "expense" ? money(Number(r.amount)) : "",
      ];
    });

    const totalIncome = rows
      .filter((r) => r.txn_type === "income")
      .reduce((s, r) => s + Number(r.amount || 0), 0);
    const totalExpense = rows
      .filter((r) => r.txn_type === "expense")
      .reduce((s, r) => s + Number(r.amount || 0), 0);

    autoTable(doc, {
      startY: 100,
      head: [["#", "Date", "Time", "Type", "Category", "Notes", "User", "Income", "Expense"]],
      body,
      styles: { fontSize: 8.5, cellPadding: 4, overflow: "linebreak" },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: "bold" },
      columnStyles: {
        0: { cellWidth: 22, halign: "right" },
        1: { cellWidth: 58 },
        2: { cellWidth: 42 },
        3: { cellWidth: 46 },
        4: { cellWidth: 78 },
        5: { cellWidth: "auto" },
        6: { cellWidth: 70 },
        7: { cellWidth: 62, halign: "right" },
        8: { cellWidth: 62, halign: "right" },
      },
      margin: { left: 40, right: 40, bottom: 40 },
      showHead: "everyPage",
      didDrawPage: () => {
        // header on continuation pages
        const info = doc.getCurrentPageInfo();
        if (info.pageNumber > 1) drawHeader(doc, generatedAt);
      },
    });

    // Summary
    let y = (doc as any).lastAutoTable?.finalY ?? 120;
    if (y > pageH - 160) {
      doc.addPage();
      drawHeader(doc, generatedAt);
      y = 100;
    }
    y += 20;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("Summary", 40, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      body: [
        ["Total Number of Transactions", String(rows.length)],
        ["Total Income", money(totalIncome)],
        ["Total Expense", money(totalExpense)],
        ["Net (Income − Expense)", money(totalIncome - totalExpense)],
      ],
      styles: { fontSize: 10, cellPadding: 5 },
      columnStyles: {
        0: { cellWidth: 240, fontStyle: "bold" },
        1: { halign: "right" },
      },
      theme: "grid",
      margin: { left: 40, right: 40, bottom: 40 },
    });
  }

  // Footer with page numbers (redrawn after all pages exist)
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFillColor(255, 255, 255);
    doc.rect(0, pageH - 30, pageW, 30, "F");
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`${APP_NAME} · ${BRANCH_NAME}`, 40, pageH - 20);
    doc.text(`Page ${i} of ${total}`, pageW - 40, pageH - 20, { align: "right" });
    doc.setTextColor(0);
  }

  const blob = doc.output("blob");
  return {
    blob,
    fileName: `company-transactions-${riyadhToday()}.pdf`,
    empty: rows.length === 0,
    count: rows.length,
  };
}

// ── Action helpers ─────────────────────────────────────────────────────────

export function openPdfBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function savePdfBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function printPdfBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "-10000px";
  iframe.src = url;
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (e) {
      console.error("[CompanyTxnPdf] print failed", e);
    }
    setTimeout(() => {
      iframe.remove();
      URL.revokeObjectURL(url);
    }, 60_000);
  };
  document.body.appendChild(iframe);
}

export async function sharePdfBlob(blob: Blob, fileName: string, text: string) {
  const file = new File([blob], fileName, { type: "application/pdf" });
  const nav = navigator as Navigator & {
    canShare?: (d: ShareData) => boolean;
    share?: (d: ShareData) => Promise<void>;
  };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text });
      return true;
    } catch (err: any) {
      if (err?.name === "AbortError") return true;
      console.warn("[CompanyTxnPdf] share failed", err);
    }
  }
  savePdfBlob(blob, fileName);
  return false;
}
