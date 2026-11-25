import { summarizeShopDay } from './daily-report/shop-summary';

export const SHOP_REPORT_TITLE = 'Shop Daily Report';
export const SHOP_REPORT_HEADERS = ['Shop Name', 'Cashier Name', 'Date', 'POS Sale', 'Cash Sale', 'Bank Sale', 'Due Sale', 'Cash Receivable', 'Plus / Minus', 'Purchase', 'Expense', 'Withdraw', 'Total Delivery', 'Delivery Amount'];
export type ReportEntry = Parameters<typeof summarizeShopDay>[1][number] & { cashier_id: string | null; txn_date: string };
export type ReportIdentity = { id: string; name: string; is_deleted?: boolean; shop_id?: string };
export type ShopDelivery = { shop_id: string; entry_date: string; total_count: number | string | null; total_amount: number | string | null };
export type ShopReportSnapshot = { shops: ReportIdentity[]; cashiers: ReportIdentity[]; entries: ReportEntry[]; deliveries?: ShopDelivery[] };
/** Number of data columns in the report (group key and the two option columns are extra on the helper sheet). */
export const SHOP_REPORT_COLS = SHOP_REPORT_HEADERS.length;
export type ReportRow = { key: string; shopId: string; cashierId: string; date: string; values: (string | number)[]; shopOption: string; cashierOption: string };
export const identityOption = (identity: ReportIdentity) => `${identity.name} · ${identity.id}`;
export function sheetDate(date: string): number {
  const value = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(value)) throw new Error(`Invalid stored Shop business date: ${date}`);
  return value / 86400000 + 25569;
}
/** Presentation mapping only: the same summary helper drives the ERP Daily Report. */
export function groupShopReport(snapshot: ShopReportSnapshot): ReportRow[] {
  const shops = new Map(snapshot.shops.map(s => [s.id, s]));
  const cashiers = new Map(snapshot.cashiers.map(c => [c.id, c]));
  const groups = new Map<string, ReportEntry[]>();
  const seen = new Set<string>();
  for (const entry of snapshot.entries) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    const key = JSON.stringify([entry.shop_id, entry.cashier_id, entry.txn_date]);
    const entries = groups.get(key) ?? [];
    entries.push(entry); groups.set(key, entries);
  }
  // Deliveries belong to a shop + date (not to a cashier): they are shown once, on the first row of that shop/day.
  const deliveries = new Map<string, { count: number; amount: number }>();
  for (const d of snapshot.deliveries ?? []) {
    const k = JSON.stringify([d.shop_id, d.entry_date]), cur = deliveries.get(k) ?? { count: 0, amount: 0 };
    cur.count += Number(d.total_count ?? 0); cur.amount += Number(d.total_amount ?? 0); deliveries.set(k, cur);
  }
  const used = new Set<string>();
  const built: ReportRow[] = [...groups.entries()].map(([key, entries]) => {
    const e = entries[0];
    if (!e) throw new Error('Empty Shop report group');
    const shop = shops.get(e.shop_id) ?? { id: e.shop_id, name: 'Deleted shop' };
    const cashier = cashiers.get(e.cashier_id ?? '') ?? { id: e.cashier_id ?? 'unassigned', name: e.cashier_id ? 'Deleted cashier' : 'Unassigned' };
    const s = summarizeShopDay(e.shop_id, entries);
    return { key, shopId: e.shop_id, cashierId: e.cashier_id ?? '', date: e.txn_date, shopOption: identityOption(shop), cashierOption: identityOption(cashier),
      values: [shop.name, cashier.name, sheetDate(e.txn_date), s.pos, s.cash, s.bank, s.credit, s.dueReceivable, s.plus - s.minus, s.purchase, s.expense, s.withdraw, 0, 0] as (string | number)[] };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.shopId.localeCompare(b.shopId) || a.cashierId.localeCompare(b.cashierId));
  for (const row of built) {
    const dk = JSON.stringify([row.shopId, row.date]), d = deliveries.get(dk);
    if (d && !used.has(dk)) { used.add(dk); row.values[12] = d.count; row.values[13] = Math.round(d.amount * 100) / 100; }
  }
  // A delivery on a day with no shop entry still has to appear.
  for (const [dk, d] of deliveries) {
    if (used.has(dk)) continue;
    const [shopId, date] = JSON.parse(dk) as [string, string];
    const shop = shops.get(shopId) ?? { id: shopId, name: 'Deleted shop' }, cashier = { id: 'unassigned', name: 'Unassigned' };
    built.push({ key: JSON.stringify([shopId, null, date]), shopId, cashierId: '', date, shopOption: identityOption(shop), cashierOption: identityOption(cashier),
      values: [shop.name, cashier.name, sheetDate(date), 0, 0, 0, 0, 0, 0, 0, 0, 0, d.count, Math.round(d.amount * 100) / 100] });
  }
  return built.sort((a, b) => a.date.localeCompare(b.date) || a.shopId.localeCompare(b.shopId) || a.cashierId.localeCompare(b.cashierId));
}

const quote = (title: string) => `'${title.replaceAll("'", "''")}'`;
/** A single spill formula owns both the visible rows and the bottom filtered totals. */
export function shopReportFormula(dataTitle: string, end: number) {
  const d = quote(dataTitle), last = Math.max(2, end), n = SHOP_REPORT_COLS;
  const lastData = colName(n + 1), shopOpt = colName(n + 2), cashOpt = colName(n + 3);
  const sums = Array.from({ length: n - 3 }, (_, i) => `SUM(CHOOSECOLS(f,${i + 4}))`).join(',');
  const zeros = Array.from({ length: n - 3 }, () => '0').join(',');
  return `=LET(d,${d}!B2:${lastData}${last},dt,${d}!D2:D${last},p,$H$5,lo,SWITCH(p,"Today",TODAY(),"Yesterday",TODAY()-1,"This Month",EOMONTH(TODAY(),-1)+1,"Last Month",EOMONTH(TODAY(),-2)+1,IF($B$6="",0,$B$6)),hi,SWITCH(p,"Today",TODAY(),"Yesterday",TODAY()-1,"This Month",EOMONTH(TODAY(),0),"Last Month",EOMONTH(TODAY(),-1),IF($E$6="",999999,$E$6)),f,FILTER(d,${d}!A2:A${last}<>"",(($B$5="All Shops")+(${d}!${shopOpt}2:${shopOpt}${last}=$B$5))>0,(($E$5="All Cashiers")+(${d}!${cashOpt}2:${cashOpt}${last}=$E$5))>0,dt>=lo,dt<=hi),IF(IFERROR(ROWS(f),0)=0,HSTACK("Grand Total","","",${zeros}),VSTACK(f,HSTACK("Grand Total","","",${sums}))))`;
}
const colName = (n: number): string => { let out = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out; return out; };
