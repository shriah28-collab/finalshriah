/** Six additional focused report worksheets. The ERP is authoritative; Google only mirrors a full snapshot. */
export type ExtraKey = 'purchase_tax' | 'daily_closing' | 'monthly_summary' | 'employee_statements' | 'my_wallet' | 'company_txn';
export type ExtraSpec = {
  key: ExtraKey; title: string; sheetTitle: string; metadataKey: string;
  headers: string[];
  /** zero-based visible column indexes that hold SAR amounts */
  money: number[];
  /** columns that get a Grand Total (a subset of `money`) */
  totals: number[];
  widths: number[];
};

export const EXTRA_REPORTS: ExtraSpec[] = [
  { key: 'purchase_tax', title: 'Purchase Tax / VAT', sheetTitle: 'Purchase Tax VAT', metadataKey: 'shriah_extra_purchase_tax_v1',
    headers: ['Entry Date', 'Invoice Date', 'Invoice No', 'Supplier', 'Supplier VAT No', 'Shop', 'Type', 'Status', 'Payment Type', 'Before Tax', 'VAT', 'After Tax', 'Paid', 'Outstanding Due', 'VAT Recoverable', 'Notes'],
    money: [9, 10, 11, 12, 13], totals: [9, 10, 11, 12, 13], widths: [100, 100, 120, 190, 150, 110, 90, 90, 110, 120, 110, 120, 110, 130, 120, 240] },
  { key: 'daily_closing', title: 'Daily Closing', sheetTitle: 'Daily Closing Report', metadataKey: 'shriah_extra_daily_closing_v1',
    headers: ['Closing Date', 'Opening Cash', 'Cash Sale', 'Withdraw', 'Purchase', 'Expense', 'Expected Cash', 'Counted Cash', 'Difference', 'Distribution Total', 'Distribution (Shops + Wholesale)', 'Status', 'Notes'],
    money: [1, 2, 3, 4, 5, 6, 7, 8, 9], totals: [2, 3, 4, 5, 9], widths: [110, 120, 120, 110, 110, 110, 125, 125, 110, 140, 320, 90, 240] },
  { key: 'monthly_summary', title: 'Monthly Summary', sheetTitle: 'Monthly Summary', metadataKey: 'shriah_extra_monthly_summary_v1',
    headers: ['Month', 'Shop', 'Cash Sale', 'POS Sale', 'Bank Sale', 'Credit Sale', 'Total Sale', 'Purchase', 'Expense', 'Withdraw', 'Net (Sale − Purchase − Expense)'],
    money: [2, 3, 4, 5, 6, 7, 8, 9, 10], totals: [2, 3, 4, 5, 6, 7, 8, 9, 10], widths: [90, 150, 120, 120, 120, 120, 130, 120, 110, 110, 220] },
  { key: 'employee_statements', title: 'Employees', sheetTitle: 'Employee Statements', metadataKey: 'shriah_extra_employee_statements_v1',
    headers: ['Date', 'Employee', 'Shop', 'Type', 'Kind', 'Money Given', 'Money Received', 'Notes'],
    money: [5, 6], totals: [5, 6], widths: [100, 200, 120, 90, 90, 130, 140, 280] },
  { key: 'my_wallet', title: 'My Wallet', sheetTitle: 'Wallet Transactions', metadataKey: 'shriah_extra_my_wallet_v1',
    headers: ['Date', 'Employee', 'Shop', 'Kind', 'Category', 'Status', 'Deposit', 'Expense', 'Note'],
    money: [6, 7], totals: [6, 7], widths: [100, 200, 120, 90, 150, 90, 120, 120, 280] },
  { key: 'company_txn', title: 'Company Transactions', sheetTitle: 'Company Transactions', metadataKey: 'shriah_extra_company_txn_v1',
    headers: ['Date', 'Type', 'Category', 'Income', 'Expense', 'Notes'],
    money: [3, 4], totals: [3, 4], widths: [100, 100, 190, 130, 130, 300] },
];

export const EXTRA_BY_KEY = Object.fromEntries(EXTRA_REPORTS.map(r => [r.key, r])) as Record<ExtraKey, ExtraSpec>;
export const EXTRA_BY_TITLE = Object.fromEntries(EXTRA_REPORTS.map(r => [r.sheetTitle, r])) as Record<string, ExtraSpec>;
export type ExtraRow = (string | number)[]; // [stable ERP id, ...visible values]

/** Validates a snapshot: unique stable ids, correct width, finite money. Visible values are returned without the id. */
export function extraRows(spec: ExtraSpec, raw: ExtraRow[]) {
  const seen = new Set<string>();
  return raw.map(r => {
    if (!Array.isArray(r) || r.length !== spec.headers.length + 1) throw new Error(`${spec.title}: unexpected ERP snapshot row shape.`);
    const id = String(r[0] ?? '');
    if (!id || seen.has(id)) throw new Error(`${spec.title}: ERP snapshot contains a missing or duplicate record ID.`);
    seen.add(id);
    const values = r.slice(1).map((v, i) => spec.money.includes(i) ? Number(v) : String(v ?? ''));
    if (spec.money.some(i => !Number.isFinite(values[i] as number))) throw new Error(`${spec.title}: invalid ERP amount for ${id}`);
    return { id, values: values as (string | number)[] };
  });
}

/** Column letter helper (A, B, … Z, AA). */
export function colLetter(index: number) {
  let n = index + 1, s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

export function expectedTotals(spec: ExtraSpec, rows: { values: (string | number)[] }[]) {
  return spec.totals.map(c => rows.reduce((sum, r) => sum + Number(r.values[c] ?? 0), 0));
}
