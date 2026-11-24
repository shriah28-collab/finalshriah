// Detailed Shop Ledger PDF exporter.
// One shop per section (with page break between shops). Every transaction
// row is preserved exactly as stored — no merging by date or type.

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { riyadhToday } from "@/lib/riyadh-time";

type ShopLite = { id: string; name: string; branch?: string | null };
type CashierLite = { id: string; name: string; shop_id?: string | null };

export type ShopLedgerInput = {
  company?: string;
  shops: ShopLite[];        // shops to include (in order)
  cashiers: CashierLite[];
  entries: any[];           // shop_entries rows (already filtered by date/shop scope)
  rangeLabel: string;
  scopeLabel: string;
};

const COMPANY_DEFAULT = "ShRiAh Group";

const money = (n: number) =>
  (Number(n) || 0).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function fmtDate(d?: string | null) {
  if (!d) return "";
  const [y, m, day] = d.split("-");
  return `${day}-${m}-${y}`;
}
function fmtTime(iso?: string | null) {
  if (!iso) return "";
  try {
    const dt = new Date(iso);
    return dt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  } catch { return ""; }
}

function entryTypeLabel(e: any): string {
  const t = e.entry_type;
  if (t === "sale") {
    const parts: string[] = [];
    if (Number(e.pos_sale) > 0) parts.push("POS");
    if (Number(e.cash_sale) > 0) parts.push("Cash");
    if (Number(e.bank_sale) > 0) parts.push("Bank");
    if (Number(e.credit_sale) > 0) parts.push("Credit");
    return parts.length ? `Sale (${parts.join("+")})` : "Sale";
  }
  if (t === "purchase") return "Purchase";
  if (t === "expense") return "Expense";
  if (t === "withdraw") return "Withdraw";
  return String(t ?? "—");
}

function totalsFor(entries: any[]) {
  const t = {
    pos: 0, cash: 0, bank: 0, credit: 0,
    purchase: 0, expense: 0, withdraw: 0, difference: 0,
  };
  for (const e of entries) {
    t.pos += Number(e.pos_sale) || 0;
    t.cash += Number(e.cash_sale) || 0;
    t.bank += Number(e.bank_sale) || 0;
    t.credit += Number(e.credit_sale) || 0;
    t.purchase += Number(e.purchase_amount) || 0;
    t.expense += Number(e.expense_amount) || 0;
    t.withdraw += Number(e.withdraw_amount) || 0;
    t.difference += Number(e.difference) || 0;
  }
  const totalSale = t.pos + t.cash + t.bank + t.credit;
  const netCash = t.cash + t.withdraw - t.purchase - t.expense;
  const netBank = t.bank - t.withdraw;
  const grand = totalSale - t.purchase - t.expense;
  return { ...t, totalSale, netCash, netBank, grand };
}

export function buildShopLedgerPdfDoc(input: ShopLedgerInput): jsPDF {
  const company = input.company || COMPANY_DEFAULT;
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const generatedAt = new Date().toLocaleString();

  // Only include shops that have entries OR are explicitly scoped
  const shopIds = new Set(input.entries.map((e) => e.shop_id));
  const shopsToRender = input.shops.filter(
    (s) => shopIds.has(s.id) || input.shops.length === 1,
  );

  if (shopsToRender.length === 0) {
    doc.setFontSize(14);
    doc.text("No transactions in the selected range.", pageW / 2, pageH / 2, { align: "center" });
    return doc;
  }

  shopsToRender.forEach((shop, idx) => {
    if (idx > 0) doc.addPage();

    // Group by shop, then chronological
    const shopEntries = input.entries
      .filter((e) => e.shop_id === shop.id)
      .sort((a, b) => {
        if (a.txn_date !== b.txn_date) return a.txn_date.localeCompare(b.txn_date);
        const at = a.created_at ? new Date(a.created_at).getTime() : 0;
        const bt = b.created_at ? new Date(b.created_at).getTime() : 0;
        return at - bt;
      });

    // ── Header
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text(company, 40, 42);
    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.text("Detailed Shop Ledger", 40, 60);

    doc.setFontSize(10);
    doc.text(`Generated: ${generatedAt}`, pageW - 40, 42, { align: "right" });
    doc.text(`Range: ${input.rangeLabel}`, pageW - 40, 58, { align: "right" });

    // Shop panel
    doc.setDrawColor(210);
    doc.setLineWidth(0.5);
    doc.line(40, 72, pageW - 40, 72);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(shop.name, 40, 92);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const meta: string[] = [];
    if (shop.branch) meta.push(`Branch: ${shop.branch}`);
    meta.push(`Entries: ${shopEntries.length}`);
    doc.text(meta.join("   ·   "), 40, 106);

    // Running balance = cumulative (cash+bank+credit sale + withdraw) - (purchase+expense)
    // Simplistic ledger running total; adjust as needed.
    let running = 0;
    const body = shopEntries.map((e) => {
      const cashierName =
        input.cashiers.find((c) => c.id === e.cashier_id)?.name ?? "";
      const cashAmt =
        (Number(e.cash_sale) || 0) - (Number(e.purchase_amount) || 0) - (Number(e.expense_amount) || 0);
      const bankAmt = (Number(e.bank_sale) || 0) - (Number(e.withdraw_amount) || 0);
      const dueAmt = Number(e.credit_sale) || 0;
      const total =
        (Number(e.pos_sale) || 0) + (Number(e.cash_sale) || 0) +
        (Number(e.bank_sale) || 0) + (Number(e.credit_sale) || 0) -
        (Number(e.purchase_amount) || 0) - (Number(e.expense_amount) || 0);
      running += total;
      const notes = (e.notes ?? "").toString();
      return [
        fmtDate(e.txn_date),
        fmtTime(e.created_at),
        cashierName,
        entryTypeLabel(e),
        notes,
        money(cashAmt),
        money(bankAmt),
        money(total),
        dueAmt ? money(dueAmt) : "",
        money(running),
      ];
    });

    autoTable(doc, {
      startY: 118,
      head: [[
        "Date", "Time", "Cashier", "Type", "Notes",
        "Cash", "Bank", "Total", "Due", "Running",
      ]],
      body,
      styles: { fontSize: 8, cellPadding: 3, overflow: "linebreak" },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: "bold", halign: "left" },
      columnStyles: {
        0: { cellWidth: 52 },
        1: { cellWidth: 38 },
        2: { cellWidth: 58 },
        3: { cellWidth: 68 },
        4: { cellWidth: "auto" },
        5: { halign: "right", cellWidth: 52 },
        6: { halign: "right", cellWidth: 52 },
        7: { halign: "right", cellWidth: 52 },
        8: { halign: "right", cellWidth: 46 },
        9: { halign: "right", cellWidth: 60 },
      },
      margin: { left: 40, right: 40 },
      showHead: "everyPage",
      didDrawPage: () => {
        const pageStr = `Page ${doc.getCurrentPageInfo().pageNumber}`;
        doc.setFontSize(8);
        doc.setTextColor(120);
        doc.text(pageStr, pageW - 40, pageH - 20, { align: "right" });
        doc.text(`${company} · Shop Ledger`, 40, pageH - 20);
        doc.setTextColor(0);
      },
    });

    // Totals block
    const t = totalsFor(shopEntries);
    const afterY = (doc as any).lastAutoTable.finalY + 18;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(`Totals — ${shop.name}`, 40, afterY);

    autoTable(doc, {
      startY: afterY + 6,
      body: [
        ["Total POS Sale", money(t.pos), "Total Purchase", money(t.purchase)],
        ["Total Cash Sale", money(t.cash), "Total Expense", money(t.expense)],
        ["Total Bank Sale", money(t.bank), "Total Withdraw", money(t.withdraw)],
        ["Total Due Sale", money(t.credit), "Difference", money(t.difference)],
        ["Total Sale", money(t.totalSale), "Grand Total", money(t.grand)],
        ["Net Cash", money(t.netCash), "Net Bank", money(t.netBank)],
      ],
      styles: { fontSize: 9, cellPadding: 4 },
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 130 },
        1: { halign: "right", cellWidth: 130 },
        2: { fontStyle: "bold", cellWidth: 130 },
        3: { halign: "right", cellWidth: 130 },
      },
      margin: { left: 40, right: 40 },
      theme: "grid",
      headStyles: { fillColor: [30, 41, 59] },
    });
  });

  return doc;
}

export function exportShopLedgerPDF(input: ShopLedgerInput) {
  const doc = buildShopLedgerPdfDoc(input);
  doc.save(`shop-ledger-${riyadhToday()}.pdf`);
}

export function buildShopLedgerPdfBlob(input: ShopLedgerInput): Blob {
  return buildShopLedgerPdfDoc(input).output("blob");
}

