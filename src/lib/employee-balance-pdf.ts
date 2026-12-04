// Employee Balance Report — professional A4 PDF export.
// One row per employee (alphabetical). Currency uses SAR.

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

export type EmployeeBalanceReportResult = {
  blob: Blob;
  fileName: string;
  empty: boolean;
  count: number;
};

type EmpRow = {
  name: string;
  receivable: number; // amount received back from employee
  moneyGiven: number; // amount given to employee
  outstanding: number; // given - received
};

export type EmployeeDateFilter = { from?: string; to?: string; label?: string };

async function fetchAll(filter?: EmployeeDateFilter): Promise<EmpRow[]> {
  const { data: emps, error } = await (supabase as any)
    .from("employees")
    .select("id, name")
    .eq("is_deleted", false)
    .order("name");
  if (error) throw error;
  const list = (emps ?? []) as { id: string; name: string }[];
  if (list.length === 0) return [];

  const ids = list.map((e) => e.id);
  const { data: entries } = await fetchAllRows(() => {
    let q: any = (supabase as any)
      .from("employee_entries")
      .select("employee_id, entry_type, amount, txn_date")
      .in("employee_id", ids)
      .eq("is_deleted", false);
    if (filter?.from) q = q.gte("txn_date", filter.from);
    if (filter?.to) q = q.lte("txn_date", filter.to);
    return q;
  });

  const totals = new Map<string, { g: number; r: number }>();
  for (const e of (entries ?? []) as any[]) {
    const t = totals.get(e.employee_id) ?? { g: 0, r: 0 };
    if (e.entry_type === "given") t.g += Number(e.amount) || 0;
    else t.r += Number(e.amount) || 0;
    totals.set(e.employee_id, t);
  }

  return list
    .map((e): EmpRow => {
      const t = totals.get(e.id) ?? { g: 0, r: 0 };
      return {
        name: e.name,
        moneyGiven: t.g,
        receivable: t.r,
        outstanding: t.g - t.r,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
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
  doc.text("Employee Balance Report", 40, 88);
  doc.setFont("helvetica", "normal");
}

export async function buildEmployeeBalancePdf(
  filter?: EmployeeDateFilter,
): Promise<EmployeeBalanceReportResult> {
  const rows = await fetchAll(filter);
  const generatedAt = new Date().toLocaleString();

  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  drawHeader(doc, generatedAt);

  if (rows.length === 0) {
    doc.setFontSize(12);
    doc.text("No data available.", pageW / 2, 140, { align: "center" });
  } else {
    const body = rows.map((r, i) => [
      String(i + 1),
      r.name,
      money(r.receivable),
      money(r.moneyGiven),
      money(r.outstanding),
    ]);

    const totalReceivable = rows.reduce((s, r) => s + r.receivable, 0);
    const totalGiven = rows.reduce((s, r) => s + r.moneyGiven, 0);
    const totalOutstanding = rows.reduce((s, r) => s + r.outstanding, 0);

    autoTable(doc, {
      startY: 100,
      head: [["#", "Employee Name", "Receivable", "Money Given", "Outstanding"]],
      body,
      styles: { fontSize: 9.5, cellPadding: 5, overflow: "linebreak" },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: "bold" },
      columnStyles: {
        0: { cellWidth: 28, halign: "right" },
        1: { cellWidth: "auto" },
        2: { cellWidth: 90, halign: "right" },
        3: { cellWidth: 90, halign: "right" },
        4: { cellWidth: 90, halign: "right" },
      },
      margin: { left: 40, right: 40, bottom: 40 },
      showHead: "everyPage",
      didDrawPage: () => {
        const info = doc.getCurrentPageInfo();
        if (info.pageNumber > 1) drawHeader(doc, generatedAt);
      },
    });

    let y = (doc as any).lastAutoTable?.finalY ?? 120;
    if (y > pageH - 170) {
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
        ["Total Employees", String(rows.length)],
        ["Total Receivable", money(totalReceivable)],
        ["Total Money Given", money(totalGiven)],
        ["Total Outstanding", money(totalOutstanding)],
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

  // Footer with page numbers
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
    fileName: `employee-balance-${riyadhToday()}.pdf`,
    empty: rows.length === 0,
    count: rows.length,
  };
}
