import { paymentsForEntry } from "./payments";
import type { TaxEntry } from "./summary";

export type LedgerStatementRow = Omit<TaxEntry, "recoverable" | "purchaser_companies"> & {
  recoverable: boolean | null;
  created_by?: string;
  shop_name?: string;
  purchaser_name?: string;
  purchaser_companies?: { name: string; legal_name?: string | null; arabic_name?: string | null; vat_number?: string | null; cr_number?: string | null } | null;
};
export const statementMoney = (n: number) => (n / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function treatmentLabel(r: LedgerStatementRow) {
  if (r.classification === "reverse_charge") return "Imports subject to reverse charge";
  if (r.classification === "import") return "Imports — customs VAT not determined";
  if (r.classification !== "domestic") return "Unclassified / Pending Review";
  return ({ standard: "Standard-rated domestic purchases", zero: "Zero-rated purchases", exempt: "Exempt purchases", out_of_scope: "Out-of-scope purchases" } as Record<string, string>)[r.vat_treatment] ?? "Unclassified / Pending Review";
}
export function summarizeStatement(input: LedgerStatementRow[]) {
  const rows = [...new Map(input.map(r => [r.id, r])).values()];
  const totals = { net: 0, vat: 0, gross: 0, eligible: 0, nonRecoverable: 0, pending: 0, cash: 0, bank: 0, due: 0 };
  const suppliers = new Map<string, { rows: LedgerStatementRow[]; net: number; vat: number; gross: number }>();
  const treatments = new Map<string, { net: number; vat: number; eligible: number; assessed: boolean }>();
  for (const r of rows) {
    const net = Number(r.net_halalas), vat = Number(r.vat_halalas), gross = Number(r.gross_halalas);
    totals.net += net; totals.vat += vat; totals.gross += gross;
    if (r.recoverable === true) totals.eligible += vat;
    else if (r.recoverable === false) totals.nonRecoverable += vat;
    else totals.pending += vat;
    const p = paymentsForEntry(r);
    totals.cash += p.cash; totals.bank += p.bank; totals.due += p.outstanding;
    const key = r.company_id ?? `unknown:${r.id}`;
    const s = suppliers.get(key) ?? { rows: [], net: 0, vat: 0, gross: 0 };
    s.rows.push(r); s.net += net; s.vat += vat; s.gross += gross; suppliers.set(key, s);
    const label = treatmentLabel(r);
    const t = treatments.get(label) ?? { net: 0, vat: 0, eligible: 0, assessed: true };
    t.net += net; t.vat += vat; if (r.recoverable === true) t.eligible += vat;
    if (r.recoverable == null) t.assessed = false;
    treatments.set(label, t);
  }
  return { rows, totals, suppliers: [...suppliers.values()], treatments: [...treatments.entries()] };
}