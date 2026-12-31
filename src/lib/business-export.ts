// Business Export utilities: produce a professional PDF summary, a full Excel
// workbook (one sheet per table), and a ZIP bundle for offline archival.
//
// This module reuses gatherAllData from backup-restore for data collection
// so the export stays in sync with the tracked BACKUP_TABLES set.

import { supabase } from "@/integrations/supabase/client";
import { riyadhDateOf, riyadhTimeOf } from "@/lib/riyadh-time";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { fetchPosDueMap } from "@/hooks/use-pos-due-map";
import { countsInCustomerBalance, unallocatedPaymentAmount } from "@/lib/customer-advances";
import * as XLSX from "xlsx";
import JSZip from "jszip";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  gatherAllData,
  SHEET_LABELS,
  BACKUP_TABLES,
  APP_CONFIG,
} from "./backup-restore";

export type ExportProgress = (msg: string, pct: number) => void;

export type ExportResult = {
  fileName: string;
  blob: Blob;
  size: number;
  records: number;
  generatedAt: string;
};

// ---------- helpers ----------

function stampParts() {
  const d = new Date();
  return {
    date: riyadhDateOf(d),
    time: riyadhTimeOf(d).slice(0, 5).replace(":", "-"),
    iso: d.toISOString(),
    human: `${riyadhDateOf(d)} ${riyadhTimeOf(d).slice(0, 5)}`,
  };
}

function num(v: any): number {
  const n = typeof v === "number" ? v : parseFloat(v);
  return isFinite(n) ? n : 0;
}

/** null = hidden from this user: "-" (the PDF font has no long dash), never 0.00 */
function money(n: number | null) {
  if (n === null) return "-";
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function fetchCompanyInfo(): Promise<Record<string, any>> {
  try {
    const { data } = await supabase.from("app_settings" as any).select("*").limit(50);
    const flat: Record<string, any> = {};
    for (const row of (data as any[]) ?? []) {
      if (row?.key && "value" in row) flat[row.key] = row.value;
      else Object.assign(flat, row);
    }
    return flat;
  } catch {
    return {};
  }
}

// ---------- summary computation ----------

type Summary = {
  company: Record<string, any>;
  generatedAt: string;
  totals: {
    totalSales: number;
    cashSales: number;
    bankSales: number;
    creditSales: number;
    posSales: number;
    collections: number;
    purchases: number;
    expenses: number;
    income: number;
    profit: number;
    cashInHand: number;
  };
  shops: { name: string; cash: number; bank: number; credit: number; pos: number; expense: number; total: number }[];
  wholesale: { totalSales: number; totalPurchases: number; totalPaid: number; totalDue: number };
  retail: { totalSales: number; cash: number; bank: number };
  products: { total: number; lowStock: { name: string; qty: number }[]; outOfStock: { name: string; qty: number }[]; totalStockValue: number | null };
  customers: { total: number; totalDue: number; top: { name: string; due: number }[] };
  suppliers: { total: number; totalPayable: number; top: { name: string; payable: number }[] };
  employees: { total: number; totalSalary: number; list: { name: string; salary: number; shop: string }[] };
  cashLedger: { openingCash: number; expected: number; counted: number; difference: number };
  overview: { income: number; expense: number };
  warehouse: { itemCount: number; totalQty: number; totalValue: number | null }; // null = cost prices are hidden from this user
  branches: { name: string; type: string }[];
  counts: Record<string, number>;
};

type WholesaleRows = { sales: any[]; purchases: any[]; products: any[]; payments: any[]; dueNow: Map<string, number>; costVisible: boolean };

/** Wholesale invoices and products are not in BACKUP_TABLES, so the summary reads them itself. */
async function fetchWholesaleRows(): Promise<WholesaleRows> {
  const [sales, purchases, products, payments, dueNow, cost] = await Promise.all([
    fetchAllRows(() => supabase.from("shop_sales").select("customer_id,total,paid_amount,due_amount").eq("is_deleted", false).neq("status", "cancelled")),
    fetchAllRows(() => supabase.from("shop_purchases").select("total").eq("is_deleted", false).neq("status", "cancelled")),
    fetchAllRows(() => supabase.from("shop_products_safe").select("name,stock,purchase_price").eq("is_deleted", false)),
    fetchAllRows(() => supabase.from("pos_payments").select("customer_id,amount,allocated_amount,kind,shop_sales!pos_payments_sale_id_fkey(is_deleted)")),
    fetchPosDueMap(),
    (supabase as any).rpc("can_view_cost"),
  ]);
  const error = sales.error ?? purchases.error ?? products.error ?? payments.error ?? cost.error;
  if (error) throw new Error(`Wholesale data did not load: ${error.message}`);
  return { sales: sales.data ?? [], purchases: purchases.data ?? [], products: products.data ?? [], payments: payments.data ?? [], dueNow, costVisible: cost.data === true };
}

function buildSummary(data: Record<string, any[]>, company: Record<string, any>, wholesale: WholesaleRows): Summary {
  const shopEntries = data.shop_entries ?? [];
  const shops = data.shops ?? [];
  const parties = data.parties ?? [];
  const employees = data.employees ?? [];
  const closings = data.daily_closings ?? [];
  const overview = data.overview_entries ?? [];

  // Per-shop
  const shopMap = new Map<string, { name: string; cash: number; bank: number; credit: number; pos: number; expense: number; total: number }>();
  for (const s of shops) shopMap.set(s.id, { name: s.name, cash: 0, bank: 0, credit: 0, pos: 0, expense: 0, total: 0 });
  let cashSales = 0, bankSales = 0, creditSales = 0, posSales = 0, dueReceived = 0, expenses = 0, purchases = 0, withdraws = 0;
  for (const e of shopEntries) {
    if (e.is_deleted) continue;
    purchases += num(e.purchase_amount); withdraws += num(e.withdraw_amount);
    const c = num(e.cash_sale), b = num(e.bank_sale), cr = num(e.credit_sale), p = num(e.pos_sale), ex = num(e.expense_amount), due = num(e.due_receivable);
    cashSales += c; bankSales += b; creditSales += cr; posSales += p; dueReceived += due; expenses += ex;
    const s = shopMap.get(e.shop_id);
    if (s) { s.cash += c; s.bank += b; s.credit += cr; s.pos += p; s.expense += ex; s.total += c + b + cr - due; }
  }
  const totalSales = cashSales + bankSales + creditSales - dueReceived;

  // Wholesale
  let wSales = 0, wPurch = 0, wPaid = 0, wDue = 0;
  for (const r of wholesale.sales) { wSales += num(r.total); wPaid += num(r.paid_amount); if (!r.customer_id) wDue += num(r.due_amount); }
  // Same rule as the Wholesale report: later payments count as received, and due is what each customer owes now.
  for (const p of wholesale.payments) if (countsInCustomerBalance(p)) wPaid += unallocatedPaymentAmount(p);
  for (const due of wholesale.dueNow.values()) wDue += Math.max(0, due);
  for (const r of wholesale.purchases) wPurch += num(r.total);

  // Products
  const activeItems = wholesale.products.map((p: any) => ({ product_name: p.name, quantity: num(p.stock), purchase_price: num(p.purchase_price) }));
  const lowStock = activeItems
    .filter((i: any) => num(i.quantity) > 0 && num(i.quantity) <= 10)
    .map((i: any) => ({ name: i.product_name, qty: num(i.quantity) }))
    .sort((a: any, b: any) => a.qty - b.qty)
    .slice(0, 25);
  const outOfStock = activeItems
    .filter((i: any) => num(i.quantity) <= 0)
    .map((i: any) => ({ name: i.product_name, qty: num(i.quantity) }))
    .slice(0, 25);
  // Same rule as everywhere: negative stock or cost counts as zero.
  const totalStockValue = wholesale.costVisible
    ? activeItems.reduce((s: number, i: any) => s + Math.max(0, i.quantity) * Math.max(0, i.purchase_price), 0)
    : null;

  // Customers / suppliers
  const customers = parties.filter((p: any) => !p.is_deleted && (p.party_type ?? "").toLowerCase().includes("cust"));
  const suppliers = parties.filter((p: any) => !p.is_deleted && !(p.party_type ?? "").toLowerCase().includes("cust"));
  const custDue = customers.map((p: any) => ({ name: p.name, due: num(p.opening_due) })).sort((a: any, b: any) => b.due - a.due);
  const supPayable = suppliers.map((p: any) => ({ name: p.name, payable: num(p.opening_payable) })).sort((a: any, b: any) => b.payable - a.payable);

  // Employees
  const activeEmp = employees.filter((e: any) => !e.is_deleted);
  const totalSalary = activeEmp.reduce((s: number, e: any) => s + num(e.monthly_salary), 0);

  // Cash / closing
  const lastClose = [...closings].filter((c: any) => !c.is_deleted).sort((a: any, b: any) => (b.closing_date ?? "").localeCompare(a.closing_date ?? ""))[0];
  const openingCash = shops.reduce((s: number, x: any) => s + num(x.opening_cash), 0);
  const expected = num(lastClose?.expected_cash);
  const counted = num(lastClose?.counted_cash);
  const difference = num(lastClose?.difference);

  // Overview income/expense
  let oIncome = 0, oExpense = 0;
  for (const o of overview) {
    if (o.is_deleted) continue;
    if ((o.entry_type ?? "").toLowerCase().includes("income")) oIncome += num(o.amount);
    else oExpense += num(o.amount);
  }

  const collections = wPaid;
  const income = oIncome + totalSales;
  const totalExpense = expenses + oExpense;
  const profit = income - purchases - totalExpense;
  const cashInHand = openingCash + cashSales + withdraws - purchases - expenses;

  const counts: Record<string, number> = {};
  for (const t of BACKUP_TABLES) counts[t] = data[t]?.length ?? 0;

  return {
    company,
    generatedAt: new Date().toLocaleString(),
    totals: { totalSales, cashSales, bankSales, creditSales, posSales, collections, purchases, expenses: totalExpense, income, profit, cashInHand },
    shops: Array.from(shopMap.values()),
    wholesale: { totalSales: wSales, totalPurchases: wPurch, totalPaid: wPaid, totalDue: wDue },
    retail: { totalSales, cash: cashSales, bank: bankSales },
    products: { total: activeItems.length, lowStock, outOfStock, totalStockValue },
    customers: { total: customers.length, totalDue: custDue.reduce((s: number, x: any) => s + x.due, 0), top: custDue.slice(0, 15) },
    suppliers: { total: suppliers.length, totalPayable: supPayable.reduce((s: number, x: any) => s + x.payable, 0), top: supPayable.slice(0, 15) },
    employees: { total: activeEmp.length, totalSalary, list: activeEmp.map((e: any) => ({ name: e.name, salary: num(e.monthly_salary), shop: e.shop_name ?? "-" })) },
    cashLedger: { openingCash, expected, counted, difference },
    overview: { income: oIncome, expense: oExpense },
    warehouse: { itemCount: activeItems.length, totalQty: activeItems.reduce((s: number, i: any) => s + num(i.quantity), 0), totalValue: totalStockValue },
    branches: shops.filter((s: any) => !s.is_deleted).map((s: any) => ({ name: s.name, type: s.shop_type ?? "standard" })),
    counts,
  };
}

// ---------- PDF ----------

function addFooter(doc: jsPDF) {
  const pages = doc.getNumberOfPages();
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Page ${i} of ${pages}`, w - 40, h - 20, { align: "right" });
    doc.text("Business Summary — Confidential", 40, h - 20);
  }
}

function sectionHeader(doc: jsPDF, title: string, y: number) {
  doc.setFillColor(20, 40, 80);
  doc.setTextColor(255);
  doc.setFontSize(11);
  doc.rect(40, y, doc.internal.pageSize.getWidth() - 80, 18, "F");
  doc.text(title, 48, y + 13);
  doc.setTextColor(0);
  return y + 26;
}

export async function generateBusinessSummaryPDF(onProgress?: ExportProgress): Promise<ExportResult> {
  onProgress?.("Preparing data…", 5);
  const company = await fetchCompanyInfo();
  const data = await gatherAllData((t, i, total) =>
    onProgress?.(`Fetching ${SHEET_LABELS[t] ?? t}`, 5 + Math.round((i / total) * 55)),
  );
  onProgress?.("Building summary…", 65);
  const s = buildSummary(data, company, await fetchWholesaleRows());

  onProgress?.("Generating PDF…", 75);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();

  // Cover
  doc.setFillColor(20, 40, 80);
  doc.rect(0, 0, W, 90, "F");
  doc.setTextColor(255);
  doc.setFontSize(20);
  doc.text(String(company.company_name ?? company.name ?? "Business Summary Report"), 40, 50);
  doc.setFontSize(11);
  doc.text(`Generated: ${s.generatedAt}`, 40, 72);
  doc.setTextColor(0);

  let y = 110;
  // Company info
  y = sectionHeader(doc, "Company Information", y);
  const companyRows = Object.entries(company).slice(0, 12).map(([k, v]) => [k, String(v ?? "")]);
  if (companyRows.length === 0) companyRows.push(["No company profile configured", ""]);
  autoTable(doc, { startY: y, head: [["Field", "Value"]], body: companyRows, styles: { fontSize: 9 }, headStyles: { fillColor: [60, 90, 140] } });
  y = (doc as any).lastAutoTable.finalY + 15;

  // Overall totals
  y = sectionHeader(doc, "Overall Business Summary", y);
  autoTable(doc, {
    startY: y,
    head: [["Metric", "Amount"]],
    body: [
      ["Total Sales", money(s.totals.totalSales)],
      ["  Cash Sales", money(s.totals.cashSales)],
      ["  Bank Sales", money(s.totals.bankSales)],
      ["  POS Sales", money(s.totals.posSales)],
      ["  Credit / Due Sales", money(s.totals.creditSales)],
      ["Total Collections", money(s.totals.collections)],
      ["Total Income", money(s.totals.income)],
      ["Total Purchases", money(s.totals.purchases)],
      ["Total Expenses", money(s.totals.expenses)],
      ["Profit / Loss", money(s.totals.profit)],
      ["Cash in Hand (est.)", money(s.totals.cashInHand)],
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [60, 90, 140] },
  });
  y = (doc as any).lastAutoTable.finalY + 15;

  // Shop summary
  y = sectionHeader(doc, "Shop / Branch Summary", y);
  autoTable(doc, {
    startY: y,
    head: [["Shop", "Cash", "Bank", "POS", "Credit", "Expense", "Total"]],
    body: s.shops.map((r) => [r.name, money(r.cash), money(r.bank), money(r.pos), money(r.credit), money(r.expense), money(r.total)]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [60, 90, 140] },
  });
  y = (doc as any).lastAutoTable.finalY + 15;

  // Wholesale
  y = sectionHeader(doc, "Wholesale Summary", y);
  autoTable(doc, {
    startY: y,
    head: [["Metric", "Amount"]],
    body: [
      ["Total Sales", money(s.wholesale.totalSales)],
      ["Total Purchases", money(s.wholesale.totalPurchases)],
      ["Total Received", money(s.wholesale.totalPaid)],
      ["Total Outstanding Due", money(s.wholesale.totalDue)],
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [60, 90, 140] },
  });
  y = (doc as any).lastAutoTable.finalY + 15;

  // Retail summary
  y = sectionHeader(doc, "Retail Summary", y);
  autoTable(doc, {
    startY: y,
    head: [["Metric", "Amount"]],
    body: [
      ["Total Retail Sales", money(s.retail.totalSales)],
      ["Cash", money(s.retail.cash)],
      ["Bank", money(s.retail.bank)],
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [60, 90, 140] },
  });
  y = (doc as any).lastAutoTable.finalY + 15;

  doc.addPage(); y = 40;

  // Products
  y = sectionHeader(doc, `Product Stock Summary (${s.products.total} items, value ${money(s.products.totalStockValue)})`, y);
  if (s.products.outOfStock.length) {
    autoTable(doc, { startY: y, head: [["Out of Stock", "Qty"]], body: s.products.outOfStock.map((p) => [p.name, p.qty]), styles: { fontSize: 9 }, headStyles: { fillColor: [180, 40, 40] } });
    y = (doc as any).lastAutoTable.finalY + 10;
  }
  if (s.products.lowStock.length) {
    autoTable(doc, { startY: y, head: [["Low Stock (≤10)", "Qty"]], body: s.products.lowStock.map((p) => [p.name, p.qty]), styles: { fontSize: 9 }, headStyles: { fillColor: [180, 120, 40] } });
    y = (doc as any).lastAutoTable.finalY + 15;
  }

  // Customers due
  y = sectionHeader(doc, `Customer Due Summary (${s.customers.total} customers, total ${money(s.customers.totalDue)})`, y);
  autoTable(doc, { startY: y, head: [["Customer", "Due"]], body: s.customers.top.map((c) => [c.name, money(c.due)]), styles: { fontSize: 9 }, headStyles: { fillColor: [60, 90, 140] } });
  y = (doc as any).lastAutoTable.finalY + 15;

  // Suppliers payable
  y = sectionHeader(doc, `Supplier Payable Summary (${s.suppliers.total} suppliers, total ${money(s.suppliers.totalPayable)})`, y);
  autoTable(doc, { startY: y, head: [["Supplier", "Payable"]], body: s.suppliers.top.map((c) => [c.name, money(c.payable)]), styles: { fontSize: 9 }, headStyles: { fillColor: [60, 90, 140] } });
  y = (doc as any).lastAutoTable.finalY + 15;

  // Employees
  y = sectionHeader(doc, `Employee Salary Summary (${s.employees.total} staff, total ${money(s.employees.totalSalary)})`, y);
  autoTable(doc, { startY: y, head: [["Name", "Shop", "Monthly Salary"]], body: s.employees.list.map((e) => [e.name, e.shop, money(e.salary)]), styles: { fontSize: 9 }, headStyles: { fillColor: [60, 90, 140] } });
  y = (doc as any).lastAutoTable.finalY + 15;

  doc.addPage(); y = 40;

  // Cash & closing
  y = sectionHeader(doc, "Cash & Daily Closing (latest)", y);
  autoTable(doc, {
    startY: y,
    head: [["Metric", "Amount"]],
    body: [
      ["Opening Cash (all shops)", money(s.cashLedger.openingCash)],
      ["Expected Cash (latest close)", money(s.cashLedger.expected)],
      ["Counted Cash", money(s.cashLedger.counted)],
      ["Difference", money(s.cashLedger.difference)],
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [60, 90, 140] },
  });
  y = (doc as any).lastAutoTable.finalY + 15;

  // Income / Expenses overview
  y = sectionHeader(doc, "Income & Expense (Overview module)", y);
  autoTable(doc, {
    startY: y,
    head: [["Metric", "Amount"]],
    body: [["Recorded Income", money(s.overview.income)], ["Recorded Expense", money(s.overview.expense)]],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [60, 90, 140] },
  });
  y = (doc as any).lastAutoTable.finalY + 15;

  // Warehouse
  y = sectionHeader(doc, "Warehouse Summary", y);
  autoTable(doc, {
    startY: y,
    head: [["Metric", "Value"]],
    body: [
      ["Item Count", String(s.warehouse.itemCount)],
      ["Total Quantity on Hand", String(s.warehouse.totalQty)],
      ["Total Stock Value", money(s.warehouse.totalValue)],
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [60, 90, 140] },
  });
  y = (doc as any).lastAutoTable.finalY + 15;

  y = (doc as any).lastAutoTable.finalY + 15;

  // Branch list
  y = sectionHeader(doc, "Branch Summary", y);
  autoTable(doc, {
    startY: y,
    head: [["Branch", "Type"]],
    body: s.branches.map((b) => [b.name, b.type]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [60, 90, 140] },
  });
  y = (doc as any).lastAutoTable.finalY + 15;

  // Company financial roll-up
  y = sectionHeader(doc, "Company Financial Summary", y);
  autoTable(doc, {
    startY: y,
    head: [["Metric", "Amount"]],
    body: [
      ["Total Revenue", money(s.totals.income)],
      ["Total Purchases", money(s.totals.purchases)],
      ["Total Expenses", money(s.totals.expenses)],
      ["Net Profit / Loss", money(s.totals.profit)],
      ["Customer Receivable", money(s.customers.totalDue + s.wholesale.totalDue)],
      ["Supplier Payable", money(s.suppliers.totalPayable)],
      ["Stock Value", money(s.warehouse.totalValue)],
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [60, 90, 140] },
  });

  addFooter(doc);

  const parts = stampParts();
  const fileName = `Business_Summary_${parts.date}_${parts.time}.pdf`;
  const blob = doc.output("blob");
  const totalRecords = Object.values(s.counts).reduce((a, b) => a + b, 0);
  onProgress?.("Done", 100);
  return { fileName, blob, size: blob.size, records: totalRecords, generatedAt: parts.iso };
}

// ---------- Excel ----------

export async function generateBusinessDataExcel(onProgress?: ExportProgress): Promise<ExportResult> {
  onProgress?.("Preparing data…", 5);
  const data = await gatherAllData((t, i, total) =>
    onProgress?.(`Fetching ${SHEET_LABELS[t] ?? t}`, 5 + Math.round((i / total) * 70)),
  );
  onProgress?.("Building Excel…", 82);

  const wb = XLSX.utils.book_new();
  const parts = stampParts();

  // Metadata sheet
  const metaAoA = [
    ["Business Data Export"],
    ["Generated At", parts.human],
    ["App", APP_CONFIG.app],
    ["Version", APP_CONFIG.version],
    [],
    ["Sheet", "Table", "Rows"],
    ...BACKUP_TABLES.map((t) => [SHEET_LABELS[t] ?? t, t, data[t]?.length ?? 0]),
  ];
  const metaWs = XLSX.utils.aoa_to_sheet(metaAoA);
  metaWs["!cols"] = [{ wch: 30 }, { wch: 30 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, metaWs, "Metadata");

  let totalRecords = 0;
  for (const t of BACKUP_TABLES) {
    const rows = data[t] ?? [];
    totalRecords += rows.length;
    const label = (SHEET_LABELS[t] ?? t).slice(0, 31);
    const ws = rows.length
      ? XLSX.utils.json_to_sheet(rows)
      : XLSX.utils.aoa_to_sheet([["(empty)"]]);

    // Auto-size columns based on longest cell in first 200 rows
    if (rows.length) {
      const cols = Object.keys(rows[0]);
      const widths = cols.map((c) => {
        let maxLen = c.length;
        for (let i = 0; i < Math.min(rows.length, 200); i++) {
          const v = rows[i][c];
          const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
          if (s.length > maxLen) maxLen = Math.min(s.length, 60);
        }
        return { wch: maxLen + 2 };
      });
      ws["!cols"] = widths;
      // Bold header + freeze first row
      const range = XLSX.utils.decode_range(ws["!ref"]!);
      for (let C = range.s.c; C <= range.e.c; C++) {
        const cellAddr = XLSX.utils.encode_cell({ r: 0, c: C });
        const cell = (ws as any)[cellAddr];
        if (cell) cell.s = { font: { bold: true } };
      }
      ws["!freeze"] = { xSplit: 0, ySplit: 1 } as any;
    }
    XLSX.utils.book_append_sheet(wb, ws, label);
  }

  onProgress?.("Packaging workbook…", 95);
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  const blob = new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const fileName = `Business_Data_${parts.date}_${parts.time}.xlsx`;
  onProgress?.("Done", 100);
  return { fileName, blob, size: blob.size, records: totalRecords, generatedAt: parts.iso };
}

// ---------- Full ZIP backup ----------

export async function generateFullBackupZip(onProgress?: ExportProgress): Promise<ExportResult> {
  onProgress?.("Generating PDF summary…", 5);
  const pdf = await generateBusinessSummaryPDF((msg, pct) => onProgress?.(msg, 5 + Math.round(pct * 0.4)));
  onProgress?.("Generating Excel workbook…", 50);
  const xlsx = await generateBusinessDataExcel((msg, pct) => onProgress?.(msg, 50 + Math.round(pct * 0.4)));
  onProgress?.("Compressing backup…", 92);

  const parts = stampParts();
  const company = await fetchCompanyInfo();
  const zip = new JSZip();
  zip.file("Business_Summary.pdf", pdf.blob);
  zip.file("Business_Data.xlsx", xlsx.blob);
  zip.file("company_information.json", JSON.stringify(company, null, 2));

  // Optional logo
  const logoUrl = (company.company_logo ?? company.logo_url ?? company.logo) as string | undefined;
  if (logoUrl && typeof logoUrl === "string") {
    try {
      const res = await fetch(logoUrl);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        const ext = (logoUrl.split(".").pop() || "png").split("?")[0].slice(0, 4);
        zip.file(`company_logo.${ext}`, buf);
      }
    } catch { /* ignore */ }
  }

  const manifest = {
    app: APP_CONFIG.app,
    app_version: APP_CONFIG.version,
    database_version: APP_CONFIG.version,
    generated_at: parts.iso,
    generated_at_human: parts.human,
    contents: [
      { file: "Business_Summary.pdf", type: "pdf", size: pdf.size },
      { file: "Business_Data.xlsx", type: "xlsx", size: xlsx.size, records: xlsx.records },
      { file: "company_information.json", type: "json" },
    ],
    total_records: xlsx.records,
    company,
    restore_hint: "Business_Data.xlsx contains one sheet per table with original IDs. Restore via Backup Center → 'Choose backup file'.",
  };
  zip.file("backup_manifest.json", JSON.stringify(manifest, null, 2));
  zip.file(
    "README.txt",
    `Business Backup\nGenerated: ${parts.human}\n\nContents:\n- Business_Summary.pdf — human-readable overview\n- Business_Data.xlsx — full relational data\n- company_information.json — company profile snapshot\n- company_logo.* — logo (if set)\n- backup_manifest.json — machine-readable manifest\n\nThis archive is designed for offline recovery and future re-import.\n`,
  );

  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  const fileName = `Business_Backup_${parts.date}_${parts.time}.zip`;
  onProgress?.("Done", 100);
  return { fileName, blob, size: blob.size, records: xlsx.records, generatedAt: parts.iso };
}

// ---------- convenience download wrappers ----------

export async function downloadBusinessSummary(onProgress?: ExportProgress) {
  const r = await generateBusinessSummaryPDF(onProgress);
  downloadBlob(r.blob, r.fileName);
  return r;
}
export async function downloadBusinessData(onProgress?: ExportProgress) {
  const r = await generateBusinessDataExcel(onProgress);
  downloadBlob(r.blob, r.fileName);
  return r;
}
export async function downloadFullBackup(onProgress?: ExportProgress) {
  const r = await generateFullBackupZip(onProgress);
  downloadBlob(r.blob, r.fileName);
  return r;
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
