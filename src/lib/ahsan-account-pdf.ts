// Ahsan Account — PDF export (A4 portrait). Built with jsPDF text and tables only,
// so no html2canvas colour issues.

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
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

export async function exportAhsanAccountPdf(opts: {
  rows: AhsanPdfRow[];
  from: string;
  to: string;
  parties: { label: string; income: number; expense: number }[];
}) {
  const { rows, from, to, parties } = opts;
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("Ahsan Account", 40, 40);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`Generated: ${riyadhToday()}`, pageW - 40, 40, { align: "right" });
  doc.setDrawColor(180);
  doc.setLineWidth(0.5);
  doc.line(40, 56, pageW - 40, 56);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(`Period: ${from} to ${to}`, 40, 76);

  const income = rows
    .filter((r) => r.txn_type === "income")
    .reduce((s, r) => s + Number(r.amount), 0);
  const expense = rows
    .filter((r) => r.txn_type === "expense")
    .reduce((s, r) => s + Number(r.amount), 0);

  autoTable(doc, {
    startY: 90,
    theme: "grid",
    head: [["Income", "Expense", "Net"]],
    body: [[money(income), money(expense), money(income - expense)]],
    styles: { fontSize: 10, cellPadding: 6 },
    headStyles: { fillColor: [20, 184, 166], textColor: 255 },
  });

  const ordered = [...rows].sort((a, b) => a.txn_date.localeCompare(b.txn_date));
  autoTable(doc, {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    startY: (doc as any).lastAutoTable.finalY + 16,
    theme: "striped",
    head: [["Date", "Type", "Category", "Shop / Employee", "Note", "Amount (SAR)"]],
    body: ordered.length
      ? ordered.map((r) => [
          r.txn_date,
          r.txn_type === "income" ? "Money in" : "Spend",
          r.category || "-",
          r.party || "-",
          r.notes ?? "",
          (r.txn_type === "income" ? "" : "-") + money(r.amount),
        ])
      : [["No entries in this period", "", "", "", "", ""]],
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    columnStyles: { 5: { halign: "right" } },
  });

  if (parties.length) {
    autoTable(doc, {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      startY: (doc as any).lastAutoTable.finalY + 16,
      theme: "grid",
      head: [["By shop / employee", "Income (SAR)", "Expense (SAR)", "Total (SAR)"]],
      body: parties.map((x) => [
        x.label,
        money(x.income),
        money(x.expense),
        money(x.income - x.expense),
      ]),
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [20, 184, 166], textColor: 255 },
      columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
    });
  }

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
