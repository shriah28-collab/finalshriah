/** Six additional focused report worksheets. The ERP is authoritative; Google only mirrors a full snapshot. */
export type ExtraKey = 'purchase_tax' | 'daily_closing' | 'monthly_summary' | 'employee_statements' | 'my_wallet' | 'company_txn' | 'shop_delivery' | 'change_log';
export type ExtraSpec = {
  key: ExtraKey; title: string; sheetTitle: string; metadataKey: string;
  headers: string[];
  /** zero-based visible column indexes that hold SAR amounts */
  money: number[];
  /** non-money numeric columns (counts) */
  counts?: number[];
  /** ISO-date columns, written as real Google dates so native date conditions work */
  dates?: number[];
  /** columns that get a Grand Total (a subset of `money` + `counts`) */
  totals: number[];
  /** columns that get a Slicer filter button above the table */
  slicers: number[];
  widths: number[];
};

export const EXTRA_REPORTS: ExtraSpec[] = [
  { key: 'purchase_tax', title: 'Purchase Tax / VAT', sheetTitle: 'Purchase Tax VAT', metadataKey: 'shriah_extra_purchase_tax_v1',
    // ZATCA-style purchase (input VAT) register. Money columns are 19-25; the order here is the order in the sheet.
    headers: ['Entry Date', 'Invoice Date', 'Invoice No', 'Invoice Type', 'Supplier', 'Supplier Legal Name', 'Supplier Arabic Name', 'Supplier VAT No', 'Supplier CR No', 'Supplier VAT Status', 'Supplier Address', 'Shop', 'Status', 'Classification', 'VAT Treatment', 'Amount Mode', 'VAT Rate', 'Payment Type', 'Payment Status', 'Before Tax', 'VAT', 'After Tax', 'Paid', 'Cash Paid', 'Bank Paid', 'Outstanding Due', 'VAT Recoverable', 'Currency', 'Bank Method', 'Bank Account', 'Bank Reference', 'Has Attachment', 'Created At', 'Notes', 'Purchaser'],
    money: [19, 20, 21, 22, 23, 24, 25], totals: [19, 20, 21, 22, 23, 24, 25],
    widths: [100, 100, 120, 100, 190, 190, 190, 150, 130, 120, 280, 110, 90, 110, 110, 110, 80, 110, 120, 120, 110, 120, 110, 110, 110, 130, 120, 80, 120, 150, 150, 110, 140, 240, 150],
    slicers: [11, 4, 12, 17, 13, 0], dates: [0, 1] },
  { key: 'daily_closing', title: 'Daily Closing', sheetTitle: 'Daily Closing Report', metadataKey: 'shriah_extra_daily_closing_v1',
    headers: ['Closing Date', 'Opening Cash', 'Cash Sale', 'Withdraw', 'Purchase', 'Expense', 'Expected Cash', 'Counted Cash', 'Difference', 'Distribution Total', 'Distribution (Shops + Wholesale)', 'Status', 'Notes'],
    money: [1, 2, 3, 4, 5, 6, 7, 8, 9], totals: [2, 3, 4, 5, 9], widths: [110, 120, 120, 110, 110, 110, 125, 125, 110, 140, 320, 90, 240], slicers: [11, 0], dates: [0] },
  { key: 'monthly_summary', title: 'Monthly Summary', sheetTitle: 'Monthly Summary', metadataKey: 'shriah_extra_monthly_summary_v1',
    headers: ['Month', 'Shop', 'Cash Sale', 'POS Sale', 'Bank Sale', 'Credit Sale', 'Total Sale', 'Purchase', 'Expense', 'Withdraw', 'Net (Sale − Purchase − Expense)'],
    money: [2, 3, 4, 5, 6, 7, 8, 9, 10], totals: [2, 3, 4, 5, 6, 7, 8, 9, 10], widths: [90, 150, 120, 120, 120, 120, 130, 120, 110, 110, 220], slicers: [1, 0], dates: [] },
  { key: 'employee_statements', title: 'Employees', sheetTitle: 'Employee Statements', metadataKey: 'shriah_extra_employee_statements_v1',
    headers: ['Date', 'Employee', 'Shop', 'Type', 'Kind', 'Money Given', 'Money Received', 'Notes'],
    money: [5, 6], totals: [5, 6], widths: [100, 200, 120, 90, 90, 130, 140, 280], slicers: [1, 2, 3, 0], dates: [0] },
  { key: 'my_wallet', title: 'My Wallet', sheetTitle: 'Wallet Transactions', metadataKey: 'shriah_extra_my_wallet_v1',
    headers: ['Date', 'Employee', 'Shop', 'Kind', 'Category', 'Status', 'Deposit', 'Expense', 'Note'],
    money: [6, 7], totals: [6, 7], widths: [100, 200, 120, 90, 150, 90, 120, 120, 280], slicers: [1, 2, 3, 4, 5, 0], dates: [0] },
  { key: 'company_txn', title: 'Company Transactions', sheetTitle: 'Company Transactions', metadataKey: 'shriah_extra_company_txn_v1',
    headers: ['Date', 'Type', 'Category', 'Income', 'Expense', 'Notes'],
    money: [3, 4], totals: [3, 4], widths: [100, 100, 190, 130, 130, 300], slicers: [1, 2, 0], dates: [0] },
  { key: 'shop_delivery', title: 'Shop Deliveries', sheetTitle: 'Shop Deliveries', metadataKey: 'shriah_extra_shop_delivery_v1',
    headers: ['Date', 'Shop', 'Delivery Man', 'Deliveries', 'Amount', 'Notes'],
    money: [4], counts: [3], totals: [3, 4], widths: [100, 150, 200, 120, 120, 280], slicers: [1, 2, 0], dates: [0] },
  // Safety copy of everything that was deleted or edited in the ERP. It only ever grows; "Delete permanently" in Settings removes rows.
  { key: 'change_log', title: 'Deleted and Changed Log', sheetTitle: 'Deleted and Changed Log', metadataKey: 'shriah_extra_change_log_v1',
    headers: ['Date', 'Time', 'Action', 'Module', 'Record Date', 'Amount', 'Changed By', 'Details', 'Record ID'],
    money: [5], totals: [], widths: [100, 80, 90, 150, 100, 110, 140, 520, 260], slicers: [2, 3, 6, 0], dates: [0] },
];

export const EXTRA_BY_KEY = Object.fromEntries(EXTRA_REPORTS.map(r => [r.key, r])) as Record<ExtraKey, ExtraSpec>;
export const EXTRA_BY_TITLE = Object.fromEntries(EXTRA_REPORTS.map(r => [r.sheetTitle, r])) as Record<string, ExtraSpec>;
export type ExtraRow = (string | number)[]; // [stable ERP id, ...visible values]

/** 'YYYY-MM-DD' -> Google/Excel serial day (a blank stays blank). */
export function isoToSheetDate(iso: string): number | string {
  if (!iso) return '';
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(t)) throw new Error(`Invalid ERP date: ${iso}`);
  return t / 86400000 + 25569;
}

/** Validates a snapshot: unique stable ids, correct width, finite money. Visible values are returned without the id. */
export function extraRows(spec: ExtraSpec, raw: ExtraRow[]) {
  const seen = new Set<string>();
  return raw.map(r => {
    if (!Array.isArray(r) || r.length !== spec.headers.length + 1) throw new Error(`${spec.title}: unexpected ERP snapshot row shape.`);
    const id = String(r[0] ?? '');
    if (!id || seen.has(id)) throw new Error(`${spec.title}: ERP snapshot contains a missing or duplicate record ID.`);
    seen.add(id);
    const values = r.slice(1).map((v, i) => spec.money.includes(i) || spec.counts?.includes(i) ? Number(v) : spec.dates?.includes(i) ? isoToSheetDate(String(v ?? '')) : String(v ?? ''));
    if ([...spec.money, ...(spec.counts ?? [])].some(i => !Number.isFinite(values[i] as number))) throw new Error(`${spec.title}: invalid ERP amount for ${id}`);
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
