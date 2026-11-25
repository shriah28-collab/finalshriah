import { SHOP_REPORT_COLS, type ReportRow } from './google-sheets-shop-report';

/** Stable helper-row slots make retries and group deletion idempotent. */
export function shopReportDelta(existing: (string | number)[][], rows: ReportRow[]) {
  const desired = new Map(rows.map(row => [row.key, [row.key, ...row.values, row.shopOption, row.cashierOption]]));
  const seen = new Set<string>();
  const free: number[] = [];
  const changes = new Map<number, (string | number)[]>();
  for (let i = 1; i < existing.length; i++) {
    const old = existing[i] ?? [];
    const key = String(old[0] ?? '');
    const next = desired.get(key);
    if (!next || seen.has(key)) {
      free.push(i);
      if (old.some(value => value !== '')) changes.set(i, Array<string>(SHOP_REPORT_COLS + 3).fill(''));
    } else {
      seen.add(key);
      if (next.some((value, col) => String(value) !== String(old[col] ?? ''))) changes.set(i, next);
    }
  }
  let end = Math.max(1, existing.length);
  for (const [key, values] of desired) {
    if (seen.has(key)) continue;
    const slot = free.shift() ?? end++;
    changes.set(slot, values);
  }
  return { changes: [...changes].map(([row, values]) => ({ row, values })), endRow: Math.max(2, end) };
}