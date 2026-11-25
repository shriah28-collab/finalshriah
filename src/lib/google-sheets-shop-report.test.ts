import { describe, expect, it } from 'vitest';
import { groupShopReport, sheetDate, type ShopReportSnapshot, type ReportEntry } from './google-sheets-shop-report';
const entry = (id: string, values: Partial<ReportEntry> = {}): ReportEntry => ({ id, shop_id: 'shop-a', cashier_id: 'cashier-a', txn_date: '2026-10-05', entry_type: 'sale', ...values });
const snapshot = (entries: ReportEntry[]): ShopReportSnapshot => ({ shops: [{ id: 'shop-a', name: 'متجر A' }, { id: 'shop-b', name: 'Shop B' }], cashiers: [{ id: 'cashier-a', name: 'Anwer' }, { id: 'cashier-b', name: 'كاشير' }], entries });
describe('Shop daily report mapping', () => {
  it('combines identical shop + cashier + date into one row with ERP financial fields', () => {
    const rows = groupShopReport(snapshot([entry('1', { pos_sale: 100, cash_sale: 20, bank_sale: 30, credit_sale: 40, due_receivable: 50, difference: 6 }), entry('2', { pos_sale: 200, cash_sale: 10, bank_sale: 15, credit_sale: 25, due_receivable: 35, difference: -2, purchase_amount: 80, withdraw_amount: 90 }), entry('3', { entry_type: 'expense', expense_amount: 70 })]));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.values).toEqual(['متجر A', 'Anwer', sheetDate('2026-10-05'), 300, 30, 45, 65, 85, 4, 80, 70, 90, 0, 0]);
  });
  it('never combines different shops, cashiers or dates', () => {
    expect(groupShopReport(snapshot([entry('1'), entry('2', { shop_id: 'shop-b' }), entry('3', { cashier_id: 'cashier-b' }), entry('4', { txn_date: '2026-10-06' })]))).toHaveLength(4);
  });
  it('edits and deletes recalculate rather than accumulating duplicated totals', () => {
    const original = entry('1', { cash_sale: 10 }), other = entry('2', { cash_sale: 20 });
    expect(groupShopReport(snapshot([original, other, original]))[0]?.values[4]).toBe(30);
    expect(groupShopReport(snapshot([{ ...original, cash_sale: 50 }, other]))[0]?.values[4]).toBe(70);
    expect(groupShopReport(snapshot([other]))[0]?.values[4]).toBe(20);
    expect(groupShopReport(snapshot([]))).toHaveLength(0);
  });
  it('retains historical references and bilingual text after directory deletion', () => {
    const input = snapshot([entry('1')]);
    input.shops[0] = { id: 'shop-a', name: 'متجر A', is_deleted: true };
    expect(groupShopReport(input)[0]?.values.slice(0, 2)).toEqual(['متجر A', 'Anwer']);
  });
});