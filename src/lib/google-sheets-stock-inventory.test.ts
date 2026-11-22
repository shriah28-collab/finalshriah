import { describe, it, expect } from 'vitest';
import { inventoryRows, inventoryDelta, inventorySearchFormula, type InventoryProduct } from './google-sheets-stock-inventory';
const product: InventoryProduct = { id: 'erp-id-1', name: 'ERP product', purchase_price: 32, sale_price: 38, stock: 85, stock_value: 2720 };
describe('Wholesale inventory synchronization rules', () => {
  it('uses the actual ERP quantity and purchase valuation, without average costing', () => expect(inventoryRows([product])[0]?.values).toEqual(['ERP product', 32, 38, 85, 2720]));
  it('retains fractional purchase costs without premature rounding', () => expect(inventoryRows([{ ...product, purchase_price: 12.1739130435, stock: 8, stock_value: 97.391304348 }])[0]?.values[4]).toBe(97.391304348));
  it('rejects duplicate product IDs rather than creating duplicate rows', () => expect(() => inventoryRows([product, product])).toThrow('duplicate ERP Product ID'));
  it('repeated delivery changes zero rows', () => expect(inventoryDelta([['id'], [product.id, ...inventoryRows([product])[0]?.values ?? []]], [product]).changes).toHaveLength(0));
  it('product name, purchase and sale price edits replace the same stable slot', () => { const d = inventoryDelta([['id'], [product.id, ...inventoryRows([product])[0]?.values ?? []]], [{ ...product, name: 'Edited', purchase_price: 34, sale_price: 40, stock_value: 2890 }]); expect(d.changes.map(r => r.row)).toEqual([1]); expect(d.changes[0]?.values).toEqual([product.id, 'Edited', 34, 40, 85, 2890]); });
  it('deleted products clear their old slots without deleting ERP records', () => expect(inventoryDelta([['id'], [product.id, 'ERP product', 32, 38, 85, 2720]], []).changes[0]?.values).toEqual(['', '', '', '', '', '']));
  it('new products receive their stable ERP identity', () => expect(inventoryDelta([], [product]).changes[0]?.values[0]).toBe(product.id));
  it('search is read-only and case-insensitive through Google SEARCH', () => expect(inventorySearchFormula(20)).toContain('ISNUMBER(SEARCH($B$4,H8:H20))'));
  for (const [event, stock] of [['purchase', 100], ['sale', 80], ['sales return', 87], ['purchase return', 82], ['stock adjustment', 75]] as const) it(`${event} reflects the latest ERP stock, not a reconstructed calculation`, () => expect(inventoryRows([{ ...product, stock, stock_value: stock * 32 }])[0]?.values.slice(3)).toEqual([stock, stock * 32]));
});