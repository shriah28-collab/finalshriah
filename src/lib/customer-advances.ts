/** Receipt residual is the only extra customer credit; allocations already reduce invoice due. */
export function unallocatedPaymentAmount(payment: { amount?: unknown; allocated_amount?: unknown }) {
  return (Math.round(Number(payment.amount ?? 0) * 100) - Math.round(Number(payment.allocated_amount ?? 0) * 100)) / 100;
}
export function refreshCustomerAccounting(qc: { invalidateQueries: (filters: { queryKey: string[] }) => unknown }) {
  for (const key of ['pos-balance','pos-customer-due-map','pos-cust-sales','pos-cust-payments','pos-sale-detail','admin-sales','wh-financials','wh-recent-entries','wh-payment-detail','customer-advances','ws-cust-sales','ws-dues','ws-payments','google-sheets-sync']) void qc.invalidateQueries({ queryKey: [key] });
}
