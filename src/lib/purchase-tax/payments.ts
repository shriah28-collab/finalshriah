import type { TaxEntry } from "./summary";

/** Payment math stays in integer halalas, independent of the VAT calculation. */
export function paymentBreakdown(gross: number, cash: number, bank: number) {
  const valid = [gross, cash, bank].every(Number.isSafeInteger) && gross >= 0 && cash >= 0 && bank >= 0 && cash + bank <= gross;
  const due = gross - cash - bank;
  return { cash, bank, due, totalPaid: cash + bank, valid,
    status: due === 0 ? "Fully Paid" : cash + bank > 0 ? "Partially Paid" : "Fully Due",
    type: cash === gross && bank === 0 ? "cash" : bank === gross && cash === 0 ? "bank" : cash + bank === 0 ? "due" : "partial" };
}

/** Empty payment inputs mean zero; unlike purchase amounts zero is valid. */
export function parsePayment(input: string): number | null {
  const raw = input.trim();
  if (raw.includes(",") && !/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(raw)) return null;
  const s = raw.replace(/,/g, "");
  if (!s) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, fraction = ""] = s.split(".");
  const n = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(n) ? n : null;
}

/** Old records are mapped on read, never rewritten (legacy Partial was cash-funded). */
export function paymentsForEntry(e: Pick<TaxEntry, "gross_halalas" | "payment_type" | "paid_halalas" | "cash_paid_halalas" | "bank_paid_halalas" | "outstanding_due_halalas">) {
  const g = Number(e.gross_halalas);
  const cash = e.cash_paid_halalas != null ? Number(e.cash_paid_halalas) : e.payment_type === "cash" ? g : e.payment_type === "partial" ? Number(e.paid_halalas ?? 0) : 0;
  const bank = e.bank_paid_halalas != null ? Number(e.bank_paid_halalas) : e.payment_type === "bank" ? g : 0;
  const p = paymentBreakdown(g, cash, bank);
  return { ...p, outstanding: Number(e.outstanding_due_halalas ?? p.due) };
}

export function paymentSummary(e: TaxEntry) {
  const p = paymentsForEntry(e);
  return `Cash ${(p.cash / 100).toFixed(2)} · Bank ${(p.bank / 100).toFixed(2)} · Due ${(p.outstanding / 100).toFixed(2)}`;
}