// Heavy wallet exports (Excel / PDF). Loaded only when a person taps Export.
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import { walletRowsToSheet, type WalletRow } from "./employee-wallet";
import { riyadhToday } from "@/lib/riyadh-time";
import { riyadhDateOf, riyadhTimeOf } from "@/lib/riyadh-time";
export { shareWalletWhatsApp } from "./employee-wallet";

export function exportWalletExcel(rows: WalletRow[], nameLookup: (id: string) => string, filename = "employee-wallet") {
  const data = walletRowsToSheet(rows, nameLookup);
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Wallet");
  XLSX.writeFile(wb, `${filename}-${riyadhToday()}.xlsx`);
}

export function exportWalletPDF(
  rows: WalletRow[],
  nameLookup: (id: string) => string,
  title = "Employee Wallet Report",
) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFontSize(14);
  doc.text(title, pageW / 2, 40, { align: "center" });
  doc.setFontSize(9);
  doc.text(`Generated: ${riyadhDateOf()} ${riyadhTimeOf()} (Riyadh)`, pageW / 2, 56, { align: "center" });

  let y = 88;
  const headers = ["Date", "Employee", "Type", "Category", "Amount", "Note"];
  const cols = [50, 110, 220, 280, 360, 430];
  doc.setFont("helvetica", "bold");
  headers.forEach((h, i) => doc.text(h, cols[i], y));
  doc.setFont("helvetica", "normal");
  y += 14;

  let totalDep = 0, totalExp = 0;
  for (const r of rows) {
    if (y > 780) { doc.addPage(); y = 60; }
    doc.text(r.txn_date, cols[0], y);
    doc.text(String(nameLookup(r.employee_id)).slice(0, 22), cols[1], y);
    doc.text(r.kind === "deposit" ? "Deposit" : "Expense", cols[2], y);
    doc.text((r.category ?? "-").slice(0, 16), cols[3], y);
    doc.text(Number(r.amount).toFixed(2), cols[4], y);
    doc.text(String(r.note ?? "").slice(0, 40), cols[5], y);
    y += 14;
    if (r.kind === "deposit" && r.status === "verified") totalDep += Number(r.amount);
    if (r.kind === "expense") totalExp += Number(r.amount);
  }

  y += 10;
  doc.setFont("helvetica", "bold");
  doc.text(`Total Deposit: SAR ${totalDep.toFixed(2)}`, 50, y); y += 14;
  doc.text(`Total Expense: SAR ${totalExp.toFixed(2)}`, 50, y); y += 14;
  doc.text(`Wallet Balance: SAR ${(totalDep - totalExp).toFixed(2)}`, 50, y);

  doc.save(`employee-wallet-${riyadhToday()}.pdf`);
}

