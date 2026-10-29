// Purchase Tax Management summary — integer halalas; amounts come from DB-computed columns only.
import { paymentsForEntry } from "./payments";
export type TaxEntry = {
  id: string; entry_type: "purchase" | "cash_in"; status: "pending" | "verified" | "rejected";
  payment_type: "cash" | "bank" | "due" | "partial" | null; paid_halalas?: number | null; recoverable: boolean;
  cash_paid_halalas?: number | null; bank_paid_halalas?: number | null; original_due_halalas?: number | null; outstanding_due_halalas?: number | null; payment_status?: string | null;
  bank_payment_method?: string | null; bank_account?: string | null; bank_reference?: string | null;
  gross_halalas: number; vat_halalas: number; net_halalas: number;
  vat_treatment: string; classification: string; invoice_no: string | null; notes: string | null; created_at: string;
  entry_date?: string; shop_id?: string; supplier_vat_no?: string | null; invoice_date?: string | null; amount_mode?: string; vat_rate_bp?: number;
  company_id?: string | null; entered_halalas?: number; ledger_id?: string | null; void_reason?: string | null;
  purchaser_companies?: { name: string } | null;
};

export function summarizeTax(rows: TaxEntry[]) {
  const s = { totalGross: 0, totalVat: 0, eligibleVat: 0, nonRecoverableVat: 0, pendingCount: 0, pendingVat: 0, cashIn: 0, cashOut: 0, cashRemaining: 0 };
  for (const r of rows) {
    if (r.status === "rejected") continue;
    const g = Number(r.gross_halalas), v = Number(r.vat_halalas);
    if (r.entry_type === "cash_in") { s.cashIn += g; continue; }
    s.totalGross += g; s.totalVat += v;
    if (!r.recoverable) s.nonRecoverableVat += v;
    else if (r.status === "verified") s.eligibleVat += v;
    if (r.status === "pending") { s.pendingCount++; s.pendingVat += v; }
    s.cashOut += paymentsForEntry(r).cash;
  }
  s.cashRemaining = s.cashIn - s.cashOut;
  return s;
}

/** Client preview of the DB VAT math (pt_entries_compute): integer halalas, half-up rounding. */
export function computeVat(entered: number, mode: "inclusive" | "exclusive", rateBp: number) {
  if (mode === "inclusive") { const net = Math.round((entered * 10000) / (10000 + rateBp)); return { net, vat: entered - net, gross: entered }; }
  const vat = Math.round((entered * rateBp) / 10000); return { net: entered, vat, gross: entered + vat };
}
