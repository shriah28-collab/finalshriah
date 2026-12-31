import { countsInCustomerBalance, unallocatedPaymentAmount } from "@/lib/customer-advances";
// Wholesale Report PDF — combined Customer Due + Product Stock report.
// A4 portrait, two sections with a forced page break between them.

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { supabase } from "@/integrations/supabase/client";
import { riyadhToday } from "@/lib/riyadh-time";
import { fetchAllRows } from "@/lib/fetch-all-rows";

const APP_NAME = "ShRiAh Group";
const BRANCH_NAME = "Wholesale";

const money = (n: number) =>
  (Number(n) || 0).toLocaleString("en", {
    style: "currency",
    currency: "SAR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export type WholesaleReportResult = {
  blob: Blob;
  fileName: string;
  empty: boolean;
  customerCount: number;
  productCount: number;
  totalDue: number;
  totalStockValue: number;
};

export type WholesaleDateFilter = { from?: string; to?: string; label?: string };

async function fetchCustomerDues(
  filter?: WholesaleDateFilter,
): Promise<{ name: string; due: number }[]> {
  const salesQ = () => {
    let q: any = supabase
      .from("shop_sales" as any)
      .select("customer_id,due_amount,status,txn_date")
      .not("customer_id", "is", null)
      .eq("is_deleted", false);
    if (filter?.from) q = q.gte("txn_date", filter.from);
    if (filter?.to) q = q.lte("txn_date", filter.to);
    return q;
  };
  const payQ = () => {
    let q: any = supabase.from("pos_payments" as any).select("customer_id,amount,allocated_amount,kind,txn_date,shop_sales!pos_payments_sale_id_fkey(is_deleted)");
    if (filter?.from) q = q.gte("txn_date", filter.from);
    if (filter?.to) q = q.lte("txn_date", filter.to);
    return q;
  };

  const [custRes, salesRes, payRes] = await Promise.all([
    fetchAllRows(() => supabase
      .from("pos_customers")
      .select("id,name,opening_due")
      .eq("is_active", true)
      .eq("is_deleted", false)),
    fetchAllRows(salesQ),
    fetchAllRows(payQ),
  ]);
  if (custRes.error) throw custRes.error;
  if (salesRes.error) throw salesRes.error;
  if (payRes.error) throw payRes.error;

  const hasFilter = !!(filter?.from || filter?.to);
  const nameMap = new Map<string, string>();
  const dueMap = new Map<string, number>();
  for (const c of custRes.data ?? []) {
    nameMap.set(c.id, c.name ?? "—");
    dueMap.set(c.id, hasFilter ? 0 : Number(c.opening_due ?? 0));
  }
  for (const s of (salesRes.data as any[]) ?? []) {
    if (!s.customer_id || s.status === "cancelled") continue;
    dueMap.set(s.customer_id, (dueMap.get(s.customer_id) ?? 0) + Number(s.due_amount ?? 0));
  }
  for (const p of (payRes.data as any[]) ?? []) {
    if (!p.customer_id || !countsInCustomerBalance(p)) continue;
    dueMap.set(p.customer_id, (dueMap.get(p.customer_id) ?? 0) - unallocatedPaymentAmount(p));
  }

  const rows = Array.from(dueMap.entries()).map(([id, due]) => ({
    name: nameMap.get(id) ?? "—",
    due: Math.max(0, Number(due) || 0),
  }));

  rows.sort((a, b) => {
    if ((a.due > 0) !== (b.due > 0)) return a.due > 0 ? -1 : 1;
    if (b.due !== a.due) return b.due - a.due;
    return a.name.localeCompare(b.name);
  });
  return rows;
}

async function fetchProductStock(): Promise<
  { costVisible: boolean; rows: { name: string; purchase: number; sale: number; stock: number }[] }
> {
  const [visible, { data, error }] = await Promise.all([
    (supabase as any).rpc("can_view_cost"),
    fetchAllRows(() => supabase
      .from("shop_products_safe")
      .select("name,purchase_price,price,stock")
      .eq("is_deleted", false)
      .gt("stock", 0)),
  ]);
  if (visible.error) throw visible.error;
  if (error) throw error;
  const rows = (data ?? []).map((p: any) => ({
    name: p.name ?? "—",
    purchase: Number(p.purchase_price ?? 0),
    sale: Number(p.price ?? 0),
    stock: Number(p.stock ?? 0),
  }));
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return { costVisible: visible.data === true, rows };
}

function drawHeader(doc: jsPDF, title: string, generatedAt: string) {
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
  doc.text(title, 40, 88);
  doc.setFont("helvetica", "normal");
}

function drawFooter(doc: jsPDF) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const info = doc.getCurrentPageInfo();
  const total = doc.getNumberOfPages();
  doc.setFontSize(8);
  doc.setTextColor(120);
  doc.text(`${APP_NAME} · ${BRANCH_NAME}`, 40, pageH - 20);
  doc.text(`Page ${info.pageNumber} of ${total}`, pageW - 40, pageH - 20, { align: "right" });
  doc.setTextColor(0);
}

export async function buildWholesaleReportPdf(
  filter?: WholesaleDateFilter,
): Promise<WholesaleReportResult> {
  const [customers, { costVisible, rows: products }] = await Promise.all([fetchCustomerDues(filter), fetchProductStock()]);
  const generatedAt = new Date().toLocaleString();

  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  const titleSuffix = filter?.label ? ` — ${filter.label}` : "";
  drawHeader(doc, `Wholesale Customer Due Report${titleSuffix}`, generatedAt);

  if (customers.length === 0) {
    doc.setFontSize(12);
    doc.text("No data available.", pageW / 2, 140, { align: "center" });
  } else {
    const totalDue = customers.reduce((s, c) => s + c.due, 0);
    autoTable(doc, {
      startY: 100,
      head: [["#", "Customer Name", "Due Amount"]],
      body: customers.map((c, i) => [String(i + 1), c.name, money(c.due)]),
      foot: [["", "Total Due from Customers", money(totalDue)]],
      styles: { fontSize: 10, cellPadding: 5 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: "bold" },
      footStyles: { fillColor: [240, 240, 240], textColor: 0, fontStyle: "bold" },
      columnStyles: {
        0: { cellWidth: 40, halign: "right" },
        1: { cellWidth: "auto" },
        2: { cellWidth: 140, halign: "right" },
      },
      margin: { left: 40, right: 40, bottom: 40 },
      showHead: "everyPage",
      showFoot: "lastPage",
      didDrawPage: () => drawFooter(doc),
    });
  }

  // ── Page 2: Product Stock ──
  doc.addPage();
  drawHeader(doc, `Wholesale Product Stock Report${titleSuffix}`, generatedAt);

  if (products.length === 0) {
    doc.setFontSize(12);
    doc.text("No data available.", pageW / 2, 140, { align: "center" });
    drawFooter(doc);
  } else {
    const totalStockValue = products.reduce((s, p) => s + p.purchase * p.stock, 0);
    autoTable(doc, {
      startY: 100,
      head: [["#", "Product Name", "Purchase Price", "Sale Price", "Stock Qty"]],
      body: products.map((p, i) => [
        String(i + 1),
        p.name,
        costVisible ? money(p.purchase) : "-",
        money(p.sale),
        String(p.stock),
      ]),
      foot: [["", "Total Stock Value", "", "", costVisible ? money(totalStockValue) : "-"]],
      styles: { fontSize: 10, cellPadding: 5 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: "bold" },
      footStyles: { fillColor: [240, 240, 240], textColor: 0, fontStyle: "bold" },
      columnStyles: {
        0: { cellWidth: 34, halign: "right" },
        1: { cellWidth: "auto" },
        2: { cellWidth: 100, halign: "right" },
        3: { cellWidth: 100, halign: "right" },
        4: { cellWidth: 70, halign: "right" },
      },
      margin: { left: 40, right: 40, bottom: 40 },
      showHead: "everyPage",
      showFoot: "lastPage",
      didDrawPage: () => drawFooter(doc),
    });
  }

  // Redraw footers with correct total page numbers.
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    // Cover previous footer with white then redraw.
    doc.setFillColor(255, 255, 255);
    doc.rect(0, pageH - 30, pageW, 30, "F");
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`${APP_NAME} · ${BRANCH_NAME}`, 40, pageH - 20);
    doc.text(`Page ${i} of ${total}`, pageW - 40, pageH - 20, { align: "right" });
    doc.setTextColor(0);
  }

  const blob = doc.output("blob");
  const totalDue = customers.reduce((s, c) => s + c.due, 0);
  const totalStockValue = products.reduce((s, p) => s + p.purchase * p.stock, 0);
  return {
    blob,
    fileName: `wholesale-report-${riyadhToday()}.pdf`,
    empty: customers.length === 0 && products.length === 0,
    customerCount: customers.length,
    productCount: products.length,
    totalDue,
    totalStockValue,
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
      console.error("[WholesaleReport] print failed", e);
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
      console.warn("[WholesaleReport] share failed", err);
    }
  }
  // Fallback: download.
  savePdfBlob(blob, fileName);
  return false;
}
