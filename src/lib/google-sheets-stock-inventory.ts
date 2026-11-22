import { statementDelta } from './google-sheets-customer-statements';

export const INVENTORY_TITLE = 'Wholesale Stock Inventory';
export const INVENTORY_HEADERS = ['Products Name', 'Purchase Price', 'Sale Price', 'Stock Qty', 'Stock Value'];
export type InventoryProduct = { id: string; name: string; purchase_price: number; sale_price: number; stock: number; stock_value: number };
export function inventoryRows(products: InventoryProduct[]) {
  const seen = new Set<string>();
  return products.map(p => {
    if (!p.id || seen.has(p.id)) throw new Error('Inventory snapshot contains a missing or duplicate ERP Product ID.');
    seen.add(p.id);
    const values = [p.name, Number(p.purchase_price), Number(p.sale_price), Number(p.stock), Number(p.stock_value)];
    if (values.slice(1).some(v => !Number.isFinite(v))) throw new Error(`Invalid ERP inventory amounts for ${p.id}`);
    return { key: p.id, values, option: '' };
  });
}
export function inventoryDelta(existing: (string | number)[][], products: InventoryProduct[]) {
  const delta = statementDelta(existing, inventoryRows(products), 6);
  return { changes: delta.changes.map(d => ({ ...d, values: d.values.slice(0, 6) })), lastRow: delta.lastRow - 16 };
}
export function inventorySearchFormula(last: number) {
  return `=IFERROR(SORT(FILTER(H8:L${last},G8:G${last}<>"",IF($B$4="",G8:G${last}<>"",ISNUMBER(SEARCH($B$4,H8:H${last})))),1,TRUE),"")`;
}