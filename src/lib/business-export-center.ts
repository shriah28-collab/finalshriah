import { unallocatedPaymentAmount } from "@/lib/customer-advances";
// Business Export Center — one combined export of selected reports across
// PDF / Excel / CSV(ZIP) / full ZIP. Reuses existing per-report data logic.

import * as XLSX from "xlsx";
import JSZip from "jszip";
import { jsPDF } from "jspdf";
import { PDFDocument } from "pdf-lib";
import { supabase } from "@/integrations/supabase/client";
import { buildShopLedgerPdfDoc } from "@/lib/shop-ledger-pdf";
import { buildWholesaleReportPdf } from "@/lib/wholesale-report-pdf";
import { buildCompanyTransactionsPdf } from "@/lib/company-transactions-pdf";
import { buildEmployeeBalancePdf } from "@/lib/employee-balance-pdf";

// ── Public types ──────────────────────────────────────────────────────────

export type ReportId = "shop" | "wholesale" | "company" | "employee";
export type FormatId = "pdf" | "xlsx" | "csv" | "zip";

export type FilterMode = "daily" | "monthly" | "custom" | "all";
export type DateFilter = {
  mode: FilterMode;
  from?: string; // yyyy-mm-dd inclusive
  to?: string;   // yyyy-mm-dd inclusive
  label: string; // human label e.g. "All Data", "Daily · 2026-07-20"
};

export const REPORT_LABEL: Record<ReportId, string> = {
  shop: "Shop Details Report",
  wholesale: "Wholesale Report",
  company: "Company Transaction Report",
  employee: "Employee Balance Report",
};

// Fixed output order per spec
export const REPORT_ORDER: ReportId[] = ["shop", "wholesale", "company", "employee"];

const APP_NAME = "ShRiAh Group";
const BRANCH_NAME = "Head Office";

const MIME = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv;charset=utf-8",
  zip: "application/zip",
};

export type OutputFile = { fileName: string; mime: string; blob: Blob };
export type BuildResult = {
  files: OutputFile[];
  generatedAt: string;
  filter: DateFilter;
  reports: ReportId[];
  empty: boolean;
};

// ── Helpers ───────────────────────────────────────────────────────────────

const money = (n: number) =>
  (Number(n) || 0).toLocaleString("en", {
    style: "currency", currency: "SAR",
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });

const todayIso = () => new Date().toISOString().slice(0, 10);

function stampSuffix(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}`;
}

async function getGeneratedBy(): Promise<string> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return "—";
    const { data: prof } = await (supabase as any)
      .from("profiles").select("name,email").eq("id", user.id).maybeSingle();
    return prof?.name || prof?.email || user.email || "—";
  } catch { return "—"; }
}

// ── Sheet abstraction (used by CSV + XLSX) ────────────────────────────────

type Sheet = {
  name: string;
  title: string;
  headers: string[];
  rows: (string | number)[][];
  totals?: (string | number | null)[];
  currencyCols?: number[];
};

// ── Fetchers (data logic) ─────────────────────────────────────────────────

async function fetchShopSections(filter: DateFilter): Promise<{
  sections: Sheet[];
  raw: { shops: any[]; cashiers: any[]; entries: any[] };
}> {
  let entriesQ: any = (supabase as any)
    .from("shop_entries")
    .select("*")
    .eq("is_deleted", false);
  if (filter.from) entriesQ = entriesQ.gte("txn_date", filter.from);
  if (filter.to)   entriesQ = entriesQ.lte("txn_date", filter.to);
  entriesQ = entriesQ.order("txn_date", { ascending: true }).order("created_at", { ascending: true });

  // Mirror the exact queries used by Shop → 3-dot Menu → Export PDF
  // (src/routes/_app/shop.tsx). Do NOT add columns that don't exist on
  // the tables — a failing select on shops made this section render empty.
  const [shopsRes, cashiersRes, entriesRes] = await Promise.all([
    (supabase as any).from("shops").select("*").eq("is_deleted", false).order("name"),
    (supabase as any).from("cashiers").select("*").eq("is_deleted", false).order("name"),
    entriesQ,
  ]);
  const shops = (shopsRes.data ?? []) as any[];
  const cashiers = (cashiersRes.data ?? []) as any[];
  const entries = (entriesRes.data ?? []) as any[];
  const shopName = (id: string) => shops.find((s) => s.id === id)?.name ?? "—";
  const cashierName = (id: string) => cashiers.find((c) => c.id === id)?.name ?? "";

  const headers = [
    "Date", "Time", "Shop", "Cashier", "Type", "Notes",
    "POS Sale", "Cash Sale", "Bank Sale", "Credit Sale",
    "Purchase", "Expense", "Withdraw", "Difference", "Total",
  ];
  let tPos=0,tCash=0,tBank=0,tCredit=0,tPur=0,tExp=0,tWd=0,tDiff=0,tTot=0;
  const rows = entries.map((e) => {
    const pos = Number(e.pos_sale) || 0;
    const cash = Number(e.cash_sale) || 0;
    const bank = Number(e.bank_sale) || 0;
    const credit = Number(e.credit_sale) || 0;
    const pur = Number(e.purchase_amount) || 0;
    const exp = Number(e.expense_amount) || 0;
    const wd  = Number(e.withdraw_amount) || 0;
    const diff = Number(e.difference) || 0;
    const total = pos + cash + bank + credit - pur - exp;
    tPos+=pos; tCash+=cash; tBank+=bank; tCredit+=credit;
    tPur+=pur; tExp+=exp; tWd+=wd; tDiff+=diff; tTot+=total;
    const t = e.created_at ? new Date(e.created_at) : null;
    return [
      e.txn_date ?? "",
      t ? t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "",
      shopName(e.shop_id),
      cashierName(e.cashier_id),
      String(e.entry_type ?? ""),
      String(e.notes ?? ""),
      pos, cash, bank, credit, pur, exp, wd, diff, total,
    ];
  });
  const totals: (string | number | null)[] = [
    "TOTAL", null, null, null, null, null,
    tPos, tCash, tBank, tCredit, tPur, tExp, tWd, tDiff, tTot,
  ];
  return {
    sections: [{
      name: "Shop Details",
      title: `Shop Details Report — ${filter.label}`,
      headers, rows, totals,
      currencyCols: [6, 7, 8, 9, 10, 11, 12, 13, 14],
    }],
    raw: { shops, cashiers, entries },
  };
}

async function fetchWholesaleSections(filter: DateFilter): Promise<Sheet[]> {
  const hasFilter = !!(filter.from || filter.to);
  let salesQ: any = (supabase as any)
    .from("shop_sales").select("customer_id,due_amount,status,txn_date")
    .not("customer_id", "is", null).eq("is_deleted", false);
  let payQ: any = (supabase as any).from("pos_payments").select("customer_id,amount,allocated_amount,kind,txn_date");
  if (filter.from) { salesQ = salesQ.gte("txn_date", filter.from); payQ = payQ.gte("txn_date", filter.from); }
  if (filter.to)   { salesQ = salesQ.lte("txn_date", filter.to);   payQ = payQ.lte("txn_date", filter.to); }

  const [custRes, salesRes, payRes, prodRes] = await Promise.all([
    supabase.from("pos_customers").select("id,name,opening_due").eq("is_active", true).eq("is_deleted", false),
    salesQ, payQ,
    supabase.from("shop_products_safe").select("name,purchase_price,price,stock").eq("is_deleted", false).gt("stock", 0),
  ]);

  const nameMap = new Map<string, string>();
  const dueMap = new Map<string, number>();
  for (const c of (custRes.data ?? []) as any[]) {
    nameMap.set(c.id, c.name ?? "—");
    dueMap.set(c.id, hasFilter ? 0 : Number(c.opening_due ?? 0));
  }
  for (const s of (salesRes.data ?? []) as any[]) {
    if (!s.customer_id || s.status === "cancelled") continue;
    dueMap.set(s.customer_id, (dueMap.get(s.customer_id) ?? 0) + Number(s.due_amount ?? 0));
  }
  for (const p of (payRes.data ?? []) as any[]) {
    if (!p.customer_id || p.kind !== "payment_in") continue;
    dueMap.set(p.customer_id, (dueMap.get(p.customer_id) ?? 0) - unallocatedPaymentAmount(p));
  }
  const customers = Array.from(dueMap.entries())
    .map(([id, due]) => ({ name: nameMap.get(id) ?? "—", due: Math.max(0, Number(due) || 0) }))
    .sort((a, b) => {
      if ((a.due > 0) !== (b.due > 0)) return a.due > 0 ? -1 : 1;
      if (b.due !== a.due) return b.due - a.due;
      return a.name.localeCompare(b.name);
    });

  const products = ((prodRes.data ?? []) as any[])
    .map((p) => ({
      name: p.name ?? "—",
      purchase: Number(p.purchase_price ?? 0),
      sale: Number(p.price ?? 0),
      stock: Number(p.stock ?? 0),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const totalDue = customers.reduce((s, c) => s + c.due, 0);
  const totalStockValue = products.reduce((s, p) => s + p.purchase * p.stock, 0);

  return [
    {
      name: "Wholesale Due",
      title: `Wholesale Customer Due — ${filter.label}`,
      headers: ["#", "Customer Name", "Due Amount"],
      rows: customers.map((c, i) => [i + 1, c.name, c.due]),
      totals: ["", "Total Due", totalDue],
      currencyCols: [2],
    },
    {
      name: "Wholesale Stock",
      title: `Wholesale Product Stock (current)`,
      headers: ["#", "Product Name", "Purchase Price", "Sale Price", "Stock Qty", "Stock Value"],
      rows: products.map((p, i) => [i + 1, p.name, p.purchase, p.sale, p.stock, p.purchase * p.stock]),
      totals: ["", "Total Stock Value", "", "", "", totalStockValue],
      currencyCols: [2, 3, 5],
    },
  ];
}

async function fetchCompanySections(filter: DateFilter): Promise<Sheet[]> {
  let q: any = (supabase as any)
    .from("company_transactions").select("*").eq("is_deleted", false);
  if (filter.from) q = q.gte("txn_date", filter.from);
  if (filter.to) q = q.lte("txn_date", filter.to);
  const { data, error } = await q
    .order("txn_date", { ascending: true }).order("created_at", { ascending: true });
  if (error) throw error;
  const rows = (data ?? []) as any[];

  const ids = Array.from(new Set(rows.map((r) => r.created_by).filter(Boolean))) as string[];
  const users = new Map<string, string>();
  if (ids.length) {
    const { data: profs } = await (supabase as any)
      .from("profiles").select("id,name,email").in("id", ids);
    for (const p of (profs ?? []) as any[]) users.set(p.id, p.name || p.email || "—");
  }

  const headers = ["#", "Date", "Time", "Type", "Category", "Notes", "User", "Income", "Expense"];
  let tIn = 0, tOut = 0;
  const body = rows.map((r, i) => {
    const t = r.created_at ? new Date(r.created_at) : null;
    const time = t ? t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
    const amt = Number(r.amount) || 0;
    if (r.txn_type === "income") tIn += amt; else tOut += amt;
    return [
      i + 1, r.txn_date ?? "", time,
      String(r.txn_type ?? "").toUpperCase(),
      r.category ?? "—", r.notes ?? "",
      r.created_by ? users.get(r.created_by) ?? "—" : "—",
      r.txn_type === "income" ? amt : 0,
      r.txn_type === "expense" ? amt : 0,
    ];
  });
  return [{
    name: "Company Transactions",
    title: `Company Transaction Details — ${filter.label}`,
    headers, rows: body,
    totals: ["", "", "", "", "", "TOTAL", "", tIn, tOut],
    currencyCols: [7, 8],
  }];
}

async function fetchEmployeeSections(filter: DateFilter): Promise<Sheet[]> {
  const { data: emps, error } = await (supabase as any)
    .from("employees").select("id,name").eq("is_deleted", false).order("name");
  if (error) throw error;
  const list = (emps ?? []) as { id: string; name: string }[];
  const totals = new Map<string, { g: number; r: number }>();
  if (list.length) {
    let q: any = (supabase as any)
      .from("employee_entries")
      .select("employee_id, entry_type, amount, txn_date")
      .in("employee_id", list.map((e) => e.id))
      .eq("is_deleted", false);
    if (filter.from) q = q.gte("txn_date", filter.from);
    if (filter.to) q = q.lte("txn_date", filter.to);
    const { data: entries } = await q;
    for (const e of (entries ?? []) as any[]) {
      const t = totals.get(e.employee_id) ?? { g: 0, r: 0 };
      if (e.entry_type === "given") t.g += Number(e.amount) || 0;
      else t.r += Number(e.amount) || 0;
      totals.set(e.employee_id, t);
    }
  }
  const rows = list.map((e) => {
    const t = totals.get(e.id) ?? { g: 0, r: 0 };
    return { name: e.name, given: t.g, receivable: t.r, outstanding: t.g - t.r };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const tR = rows.reduce((s, r) => s + r.receivable, 0);
  const tG = rows.reduce((s, r) => s + r.given, 0);
  const tO = rows.reduce((s, r) => s + r.outstanding, 0);

  return [{
    name: "Employee Balance",
    title: `Employee Balance — ${filter.label}`,
    headers: ["#", "Employee Name", "Receivable", "Money Given", "Outstanding"],
    rows: rows.map((r, i) => [i + 1, r.name, r.receivable, r.given, r.outstanding]),
    totals: ["", `TOTAL (${rows.length})`, tR, tG, tO],
    currencyCols: [2, 3, 4],
  }];
}

// ── XLSX / CSV builders ───────────────────────────────────────────────────

function buildWorkbookBlob(sheetsByReport: { report: ReportId; sheets: Sheet[] }[]): {
  blob: Blob; hasData: boolean;
} {
  const wb = XLSX.utils.book_new();
  let hasData = false;

  for (const { sheets } of sheetsByReport) {
    for (const s of sheets) {
      const aoa: any[][] = [];
      aoa.push([s.title]);
      aoa.push([]);
      aoa.push(s.headers);
      for (const r of s.rows) aoa.push(r);
      if (s.totals) aoa.push(s.totals.map((v) => (v == null ? "" : v)));
      if (s.rows.length === 0) aoa.push(["No data available."]);
      else hasData = true;

      const ws = XLSX.utils.aoa_to_sheet(aoa);
      const lastCol = Math.max(0, s.headers.length - 1);
      ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } }];
      (ws as any)["!views"] = [{ state: "frozen", ySplit: 3, xSplit: 0 }];

      // widths
      const widths: number[] = [];
      for (let c = 0; c <= lastCol; c++) {
        let max = String(s.headers[c] ?? "").length;
        for (const row of s.rows) {
          const v = row[c];
          const l = v == null ? 0 : String(v).length;
          if (l > max) max = l;
        }
        widths.push(Math.min(60, Math.max(10, max + 2)));
      }
      ws["!cols"] = widths.map((w) => ({ wch: w }));
      // currency format
      const dataStart = 3;
      const dataEnd = dataStart + s.rows.length + (s.totals ? 1 : 0);
      for (const col of s.currencyCols ?? []) {
        for (let r = dataStart; r < dataEnd; r++) {
          const addr = XLSX.utils.encode_cell({ r, c: col });
          const cell = (ws as any)[addr];
          if (cell && typeof cell.v === "number") {
            cell.z = '"SAR" #,##0.00;[Red]-"SAR" #,##0.00';
          }
        }
      }
      XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
    }
  }

  const array = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return { blob: new Blob([array], { type: MIME.xlsx }), hasData };
}

function sheetsToCsv(sheets: Sheet[]): { blob: Blob; hasData: boolean } {
  const esc = (v: any) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [];
  let hasData = false;
  sheets.forEach((s, i) => {
    if (i > 0) lines.push("");
    lines.push(esc(s.title));
    lines.push(s.headers.map(esc).join(","));
    if (s.rows.length === 0) lines.push("No data available.");
    else { hasData = true; for (const r of s.rows) lines.push(r.map(esc).join(",")); }
    if (s.totals) lines.push(s.totals.map((v) => esc(v ?? "")).join(","));
  });
  return {
    blob: new Blob(["\uFEFF" + lines.join("\r\n")], { type: MIME.csv }),
    hasData,
  };
}

// ── PDF builders ──────────────────────────────────────────────────────────

type CoverMeta = {
  filter: DateFilter;
  generatedBy: string;
  generatedAt: string;
  reports: ReportId[];
};

function buildCoverPdfBlob(meta: CoverMeta): Blob {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  // Top band
  doc.setFillColor(30, 41, 59);
  doc.rect(0, 0, pageW, 120, "F");
  doc.setTextColor(255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(24);
  doc.text(APP_NAME, 40, 60);
  doc.setFontSize(12);
  doc.setFont("helvetica", "normal");
  doc.text(`Branch: ${BRANCH_NAME}`, 40, 82);
  doc.text("Business Report", 40, 102);

  // Body
  doc.setTextColor(0);
  let y = 180;
  const line = (label: string, value: string) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(label, 60, y);
    doc.setFont("helvetica", "normal");
    doc.text(value, 240, y);
    y += 22;
  };
  const rangeText = meta.filter.from || meta.filter.to
    ? `${meta.filter.from ?? "…"}  to  ${meta.filter.to ?? "…"}`
    : "All available data";
  const modeText = ({
    daily: "Daily", monthly: "Monthly",
    custom: "Custom Date Range", all: "All Data",
  } as Record<FilterMode, string>)[meta.filter.mode];

  line("Report Filter:", modeText);
  line("Date Range:", rangeText);
  line("Generated By:", meta.generatedBy);
  line("Generated At:", meta.generatedAt);
  y += 6;
  doc.setDrawColor(200); doc.line(60, y, pageW - 60, y); y += 24;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Included Reports", 60, y); y += 20;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  meta.reports.forEach((r, i) => {
    doc.text(`${i + 1}.  ${REPORT_LABEL[r]}`, 80, y);
    y += 18;
  });

  // Footer
  doc.setFontSize(9);
  doc.setTextColor(140);
  doc.text(`${APP_NAME} · Business Export Center`, 40, pageH - 24);
  doc.text("Cover Page", pageW - 40, pageH - 24, { align: "right" });

  return doc.output("blob");
}

async function buildShopPdfBlob(filter: DateFilter): Promise<{ blob: Blob; empty: boolean }> {
  const { raw } = await fetchShopSections(filter);
  const doc = buildShopLedgerPdfDoc({
    shops: raw.shops,
    cashiers: raw.cashiers,
    entries: raw.entries,
    rangeLabel: filter.label,
    scopeLabel: "All shops",
  });
  return { blob: doc.output("blob"), empty: raw.entries.length === 0 };
}

async function buildReportPdfBlob(
  report: ReportId,
  filter: DateFilter,
): Promise<{ blob: Blob; empty: boolean }> {
  if (report === "shop") return buildShopPdfBlob(filter);
  if (report === "wholesale") {
    const r = await buildWholesaleReportPdf({ from: filter.from, to: filter.to, label: filter.label });
    return { blob: r.blob, empty: r.empty };
  }
  if (report === "company") {
    const r = await buildCompanyTransactionsPdf({ from: filter.from, to: filter.to, label: filter.label });
    return { blob: r.blob, empty: r.empty };
  }
  const r = await buildEmployeeBalancePdf({ from: filter.from, to: filter.to, label: filter.label });
  return { blob: r.blob, empty: r.empty };
}

async function mergePdfBlobs(blobs: Blob[]): Promise<Blob> {
  const merged = await PDFDocument.create();
  for (const b of blobs) {
    const src = await PDFDocument.load(await b.arrayBuffer());
    const pages = await merged.copyPages(src, src.getPageIndices());
    pages.forEach((p) => merged.addPage(p));
  }
  const bytes = await merged.save();
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Blob([buf], { type: MIME.pdf });
}

// ── Public API ────────────────────────────────────────────────────────────

export type BuildOptions = {
  reports: ReportId[];
  formats: FormatId[];
  filter: DateFilter;
  onProgress?: (msg: string, pct: number) => void;
};

export async function buildBusinessExport(opts: BuildOptions): Promise<BuildResult> {
  const filter = opts.filter;
  const wantsPdf = opts.formats.includes("pdf");
  const wantsXlsx = opts.formats.includes("xlsx");
  const wantsCsv = opts.formats.includes("csv");
  const wantsZip = opts.formats.includes("zip");
  // ZIP alone → include everything inside the zip
  const zipIncludesAll = wantsZip && !wantsPdf && !wantsXlsx && !wantsCsv;

  const orderedReports = REPORT_ORDER.filter((r) => opts.reports.includes(r));
  const suffix = stampSuffix();
  const progress = (m: string, p: number) => opts.onProgress?.(m, Math.round(p));

  const generatedBy = await getGeneratedBy();
  const generatedAt = new Date().toLocaleString();

  const files: OutputFile[] = [];
  let anyData = false;

  // Pre-fetch section data once (used by xlsx/csv)
  progress("Fetching data…", 5);
  const sectionMap = new Map<ReportId, Sheet[]>();
  const shopRaw = orderedReports.includes("shop") ? await fetchShopSections(filter) : null;
  if (shopRaw) sectionMap.set("shop", shopRaw.sections);
  if (orderedReports.includes("wholesale")) sectionMap.set("wholesale", await fetchWholesaleSections(filter));
  if (orderedReports.includes("company")) sectionMap.set("company", await fetchCompanySections(filter));
  if (orderedReports.includes("employee")) sectionMap.set("employee", await fetchEmployeeSections(filter));
  progress("Data ready", 25);

  const sheetsByReport = orderedReports.map((r) => ({ report: r, sheets: sectionMap.get(r)! }));

  // Combined PDF
  let combinedPdfBlob: Blob | null = null;
  if (wantsPdf || wantsZip || zipIncludesAll) {
    progress("Building combined PDF…", 35);
    const cover = buildCoverPdfBlob({ filter, generatedBy, generatedAt, reports: orderedReports });
    const reportBlobs: Blob[] = [cover];
    let idx = 0;
    for (const r of orderedReports) {
      idx += 1;
      progress(`PDF · ${REPORT_LABEL[r]}`, 35 + Math.round((idx / orderedReports.length) * 25));
      const { blob, empty } = await buildReportPdfBlob(r, filter);
      if (!empty) anyData = true;
      reportBlobs.push(blob);
    }
    combinedPdfBlob = await mergePdfBlobs(reportBlobs);
    if (wantsPdf) {
      files.push({
        fileName: `Business_Report_${suffix}.pdf`,
        mime: MIME.pdf, blob: combinedPdfBlob,
      });
    }
  }

  // Combined XLSX
  let combinedXlsxBlob: Blob | null = null;
  if (wantsXlsx || zipIncludesAll) {
    progress("Building Excel workbook…", 65);
    const built = buildWorkbookBlob(sheetsByReport);
    combinedXlsxBlob = built.blob;
    if (built.hasData) anyData = true;
    if (wantsXlsx) {
      files.push({
        fileName: `Business_Report_${suffix}.xlsx`,
        mime: MIME.xlsx, blob: combinedXlsxBlob,
      });
    }
  }

  // CSV ZIP (multiple csv → one zip; CSV can't hold multiple sheets)
  let csvZipBlob: Blob | null = null;
  const csvFiles: { name: string; blob: Blob }[] = [];
  if (wantsCsv || zipIncludesAll) {
    progress("Building CSV files…", 75);
    for (const { report, sheets } of sheetsByReport) {
      const built = sheetsToCsv(sheets);
      if (built.hasData) anyData = true;
      const nameMap: Record<ReportId, string> = {
        shop: "Shop.csv",
        wholesale: "Wholesale.csv",
        company: "CompanyTransactions.csv",
        employee: "EmployeeBalance.csv",
      };
      csvFiles.push({ name: nameMap[report], blob: built.blob });
    }
    if (wantsCsv && csvFiles.length > 0) {
      if (csvFiles.length === 1) {
        files.push({
          fileName: `Business_Report_${suffix}_${csvFiles[0].name}`,
          mime: MIME.csv, blob: csvFiles[0].blob,
        });
      } else {
        const zip = new JSZip();
        for (const f of csvFiles) zip.file(f.name, f.blob);
        csvZipBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
        files.push({
          fileName: `Business_Report_CSV_${suffix}.zip`,
          mime: MIME.zip, blob: csvZipBlob,
        });
      }
    }
  }

  // Full ZIP (contains PDF + Excel + CSV/ folder)
  if (wantsZip) {
    progress("Compressing full ZIP…", 90);
    const zip = new JSZip();
    if (combinedPdfBlob) zip.file(`Business_Report.pdf`, combinedPdfBlob);
    if (combinedXlsxBlob) zip.file(`Business_Report.xlsx`, combinedXlsxBlob);
    if (csvFiles.length > 0) {
      const csvDir = zip.folder("CSV")!;
      for (const f of csvFiles) csvDir.file(f.name, f.blob);
    }
    const zBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
    files.push({
      fileName: `Business_Backup_${suffix}.zip`,
      mime: MIME.zip, blob: zBlob,
    });
  }

  progress("Done", 100);
  return {
    files, generatedAt: new Date().toISOString(),
    filter, reports: orderedReports,
    empty: !anyData,
  };
}

// ── Action helpers ────────────────────────────────────────────────────────

export function openBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function printPdfBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed"; iframe.style.right = "-10000px";
  iframe.src = url;
  iframe.onload = () => {
    try { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); } catch { /* ignore */ }
    setTimeout(() => { iframe.remove(); URL.revokeObjectURL(url); }, 60_000);
  };
  document.body.appendChild(iframe);
}

export async function shareBlobs(
  files: { blob: Blob; fileName: string; mime: string }[],
  text: string,
) {
  const nav = navigator as Navigator & {
    canShare?: (d: ShareData) => boolean;
    share?: (d: ShareData) => Promise<void>;
  };
  const fileObjs = files.map((f) => new File([f.blob], f.fileName, { type: f.mime }));
  if (nav.share && nav.canShare?.({ files: fileObjs })) {
    try { await nav.share({ files: fileObjs, text }); return true; }
    catch (err: any) { if (err?.name === "AbortError") return true; }
  }
  for (const f of files) saveBlob(f.blob, f.fileName);
  return false;
}

// ── Date filter helpers (used by UI) ──────────────────────────────────────

export function buildFilter(
  mode: FilterMode,
  input: { day?: string; year?: number; month?: number; from?: string; to?: string },
): DateFilter {
  if (mode === "all") return { mode, label: "All Data" };
  if (mode === "daily") {
    const d = input.day ?? todayIso();
    return { mode, from: d, to: d, label: `Daily · ${d}` };
  }
  if (mode === "monthly") {
    const now = new Date();
    const y = input.year ?? now.getFullYear();
    const m = input.month ?? now.getMonth() + 1;
    const first = new Date(y, m - 1, 1);
    const last = new Date(y, m, 0);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const monthName = first.toLocaleString("en", { month: "long" });
    return { mode, from: iso(first), to: iso(last), label: `Monthly · ${monthName} ${y}` };
  }
  // custom
  const from = input.from ?? todayIso();
  const to = input.to ?? todayIso();
  return { mode, from, to, label: `Custom · ${from} → ${to}` };
}
