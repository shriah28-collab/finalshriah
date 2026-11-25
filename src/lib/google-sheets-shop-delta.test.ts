import { describe, expect, it } from 'vitest';
import { shopReportDelta } from './google-sheets-shop-delta';
import { groupShopReport, SHOP_REPORT_HEADERS, type ShopReportSnapshot } from './google-sheets-shop-report';
const snapshot: ShopReportSnapshot = { shops: [{ id: 's', name: 'Shop' }], cashiers: [{ id: 'c', name: 'Cashier' }], entries: [{ id: 'e', shop_id: 's', cashier_id: 'c', txn_date: '2026-11-21', entry_type: 'sale', cash_sale: 10 }] };
const rows = groupShopReport(snapshot);
const old = [['group_key', ...SHOP_REPORT_HEADERS, 'shop_option', 'cashier_option'], ...rows.map(r => [r.key, ...r.values, r.shopOption, r.cashierOption])];
describe('incremental Shop report delivery', () => {
  it('does not rewrite unchanged grouped records on retry', () => { expect(shopReportDelta(old, rows).changes).toEqual([]); });
  it('updates the same row after aggregation changes', () => {
    const changed = groupShopReport({ ...snapshot, entries: [...snapshot.entries, { ...snapshot.entries[0], id: 'e2', shop_id: 's', cashier_id: 'c', txn_date: '2026-11-21', entry_type: 'sale', cash_sale: 20 }] });
    const plan = shopReportDelta(old, changed);
    expect(plan.changes).toHaveLength(1); expect(plan.changes[0]?.row).toBe(1); expect(plan.changes[0]?.values[5]).toBe(30);
  });
  it('clears a removed group without deleting unrelated rows', () => { expect(shopReportDelta(old, []).changes).toEqual([{ row: 1, values: Array<string>(SHOP_REPORT_HEADERS.length + 3).fill('') }]); });
  it('reuses deleted group slots and removes duplicate keys', () => {
    const plan = shopReportDelta([...old, old[1] ?? []], rows);
    expect(plan.changes).toEqual([{ row: 2, values: Array<string>(SHOP_REPORT_HEADERS.length + 3).fill('') }]);
    const replacement = groupShopReport({ ...snapshot, entries: [{ id: 'e', shop_id: 's', cashier_id: 'c', txn_date: '2026-11-22', entry_type: 'sale', cash_sale: 10 }] });
    expect(shopReportDelta(old, replacement).changes).toHaveLength(1);
    expect(shopReportDelta(old, replacement).changes[0]?.row).toBe(1);
  });
});