type SaleRow = { cash_sale?: unknown; bank_sale?: unknown; credit_sale?: unknown; due_receivable?: unknown };

/** Total Sale = Cash + Bank + Credit − Due Receivable. POS Sale is what the POS recorded of the same money, so it is never added. */
export function saleTotal(e: SaleRow): number {
  return (Number(e.cash_sale) || 0) + (Number(e.bank_sale) || 0) + (Number(e.credit_sale) || 0) - (Number(e.due_receivable) || 0);
}
