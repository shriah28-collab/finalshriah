import { unallocatedPaymentAmount } from './customer-advances';

export type LedgerSale = { id: string; invoice_number: string | number; total: unknown; paid_amount: unknown; due_amount: unknown; created_at: string; status: string | null; payment_method: string | null; is_deleted?: boolean };
export type LedgerPayment = { id: string; amount: unknown; allocated_amount?: unknown; method: string; created_at: string; kind: string; notes?: string | null; sale_id?: string | null };
export type CustomerLedgerActivity = { key: string; ts: string; date: string; label: string; sub: string; reference: string; debit: number; credit: number; balance: number };
const cents = (value: unknown) => Math.round(Number(value ?? 0) * 100);

/** Same accounting as the ERP statement: invoice paid + residual receipts, never a second allocation credit. */
export function customerStatementLedger(opening: number, sales: LedgerSale[], payments: LedgerPayment[]): CustomerLedgerActivity[] {
  const items: Omit<CustomerLedgerActivity, 'balance'>[] = [];
  for (const s of [...sales].sort((a,b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))) {
    if (s.is_deleted || s.status === 'cancelled') continue;
    items.push({ key: `sale:${s.id}`, ts: s.created_at, date: new Date(s.created_at).toLocaleDateString(), label: `Sale #${s.invoice_number}`, reference: String(s.invoice_number), sub: `Paid ${Number(s.paid_amount).toFixed(2)} · Due ${Number(s.due_amount).toFixed(2)}`, debit: Number(s.total), credit: 0 });
    if (Number(s.paid_amount) > 0) items.push({ key: `sale-payment:${s.id}`, ts: s.created_at, date: new Date(s.created_at).toLocaleDateString(), label: 'Sale payment', reference: String(s.invoice_number), sub: `Via ${s.payment_method}`, debit: 0, credit: Number(s.paid_amount) });
    // A return (or another correction) lowers the invoice due without a payment; show it, or the balance stays too high.
    const lowered = cents(s.total) - cents(s.paid_amount) - cents(s.due_amount);
    if (lowered > 0) items.push({ key: `sale-return:${s.id}`, ts: s.created_at, date: new Date(s.created_at).toLocaleDateString(), label: s.status?.includes('returned') ? 'Sales return' : 'Due adjustment', reference: String(s.invoice_number), sub: `Sale #${s.invoice_number}`, debit: 0, credit: lowered / 100 });
  }
  for (const p of [...payments].sort((a,b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))) {
    if (p.kind === 'sale_partial') continue;
    items.push({ key: `payment:${p.id}`, ts: p.created_at, date: new Date(p.created_at).toLocaleDateString(), label: p.kind === 'refund' ? 'Refund' : 'Payment In', reference: p.id, sub: p.notes ?? `via ${p.method}`, debit: 0, credit: p.kind === 'payment_in' ? unallocatedPaymentAmount(p) : Number(p.amount) });
  }
  // Stable sort retains sale-before-sale-payment and sale-before-receipt ties, just like the ERP UI.
  items.sort((a,b) => a.ts.localeCompare(b.ts));
  let balance = cents(opening);
  return items.map(it => { balance += cents(it.debit) - cents(it.credit); return { ...it, balance: balance / 100 }; });
}
