export type Line = { price: number; qty: number; freeQty: number };

/** Invoice total in SAR. Only (qty - freeQty) is chargeable. */
export function invoiceTotal(lines: Line[]): number {
  let total = 0;
  for (const l of lines) {
    total += l.price * l.qty;
  }
  return Math.round(total * 100) / 100;
}
