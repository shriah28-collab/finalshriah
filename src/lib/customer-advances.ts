/** Receipt residual is the only extra customer credit; allocations already reduce invoice due. */
export function unallocatedPaymentAmount(payment: { amount?: unknown; allocated_amount?: unknown }) {
  return (Math.round(Number(payment.amount ?? 0) * 100) - Math.round(Number(payment.allocated_amount ?? 0) * 100)) / 100;
}
/** A receipt that lowers a customer's balance: money in, unless its own invoice was deleted (same rule as pos_customer_balance). */
export function countsInCustomerBalance(payment: { kind?: string | null; shop_sales?: { is_deleted?: boolean | null } | null }) {
  return payment.kind === "payment_in" && payment.shop_sales?.is_deleted !== true;
}
export function refreshCustomerAccounting(qc: { invalidateQueries: (filters: { queryKey: string[] }) => unknown }) {
  for (const key of ['pos-balance','pos-customer-due-map','pos-cust-sales','pos-cust-payments','pos-sale-detail','admin-sales','wh-financials','wh-recent-entries','wh-payment-detail','customer-advances','ws-cust-sales','ws-dues','ws-payments','google-sheets-sync']) void qc.invalidateQueries({ queryKey: [key] });
}
