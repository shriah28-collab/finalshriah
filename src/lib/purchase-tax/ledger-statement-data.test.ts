import { describe, expect, it } from "vitest";
import { summarizeStatement, treatmentLabel, type LedgerStatementRow } from "./ledger-statement-data";
const row = (p: Partial<LedgerStatementRow> = {}): LedgerStatementRow => ({ id: "a", entry_type: "purchase", status: "verified", company_id: "supplier-a", net_halalas: 10000, vat_halalas: 1500, gross_halalas: 11500, vat_treatment: "standard", classification: "domestic", recoverable: true, payment_type: "cash", invoice_no: "INV-1", notes: null, created_at: "", ...p });
describe("read-only statement aggregation", () => {
  it("deduplicates purchases and reconciles supplier subtotals", () => {
    const a = row(), b = row({ id: "b", company_id: "supplier-b", net_halalas: 20000, vat_halalas: 3000, gross_halalas: 23000 });
    const s = summarizeStatement([a, a, b]);
    expect(s.rows).toHaveLength(2); expect(s.totals).toMatchObject({ net: 30000, vat: 4500, gross: 34500 });
    expect(s.suppliers.reduce((v, g) => v + g.gross, 0)).toBe(34500);
  });
  it("uses mutually exclusive recorded VAT eligibility", () => {
    const s = summarizeStatement([row(), row({ id: "b", recoverable: false }), row({ id: "c", recoverable: null })]);
    expect(s.totals).toMatchObject({ eligible: 1500, nonRecoverable: 1500, pending: 1500, vat: 4500 });
  });
  it("distinguishes exempt, zero and unknown import classifications", () => {
    expect(treatmentLabel(row({ vat_treatment: "zero" }))).toBe("Zero-rated purchases");
    expect(treatmentLabel(row({ vat_treatment: "exempt" }))).toBe("Exempt purchases");
    expect(treatmentLabel(row({ classification: "import" }))).toBe("Imports — customs VAT not determined");
    expect(treatmentLabel(row({ classification: "reverse_charge" }))).toBe("Imports subject to reverse charge");
  });
  it("keeps bank and supplier due separate using saved payment records", () => {
    const s = summarizeStatement([row({ payment_type: "partial", cash_paid_halalas: 2000, bank_paid_halalas: 3000, outstanding_due_halalas: 6500 })]);
    expect(s.totals).toMatchObject({ cash: 2000, bank: 3000, due: 6500, vat: 1500 });
  });
});