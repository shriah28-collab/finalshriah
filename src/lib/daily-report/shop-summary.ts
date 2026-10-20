// Daily Report — Shop summary. Read-only aggregation of existing shop_entries rows,
// mirroring the Shop Page report rules (src/routes/_app/shop.tsx perShop / buildReportInput):
//   Total Sale = POS + Cash + Bank + Credit; Plus/Minus come from the stored `difference` column.
export type ShopDaySummary = {
  cash: number; bank: number; credit: number; pos: number; dueReceivable: number;
  plus: number; minus: number; totalSale: number;
  expense: number; withdraw: number; purchase: number; entryCount: number;
};

type Entry = {
  id: string; shop_id: string; entry_type?: string;
  pos_sale?: number | string; cash_sale?: number | string; bank_sale?: number | string; credit_sale?: number | string;
   difference?: number | string; due_receivable?: number | string; expense_amount?: number | string; withdraw_amount?: number | string; purchase_amount?: number | string;
};

const n = (v: unknown) => Number(v) || 0;

export function summarizeShopDay(shopId: string, entries: Entry[]): ShopDaySummary {
  const s: ShopDaySummary = { cash: 0, bank: 0, credit: 0, pos: 0, dueReceivable: 0, plus: 0, minus: 0, totalSale: 0, expense: 0, withdraw: 0, purchase: 0, entryCount: 0 };
  const seen = new Set<string>();
  for (const e of entries) {
    if (e.shop_id !== shopId || seen.has(e.id)) continue;
    seen.add(e.id);
    s.entryCount++;
    s.pos += n(e.pos_sale);
    s.cash += n(e.cash_sale);
    s.bank += n(e.bank_sale);
    s.credit += n(e.credit_sale);
    // Collection of previous due/baki, independent of today's Credit Sale.
    s.dueReceivable += n(e.due_receivable);
    const d = n(e.difference);
    if (d > 0) s.plus += d; else if (d < 0) s.minus += -d;
    if (e.entry_type === "expense") s.expense += n(e.expense_amount);
    s.withdraw += n(e.withdraw_amount);
    s.purchase += n(e.purchase_amount);
  }
  s.totalSale = s.pos + s.cash + s.bank + s.credit;
  return s;
}

/** Current business date (YYYY-MM-DD) in Asia/Dhaka. */
export function dhakaToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
