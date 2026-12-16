// Shared helpers for the invoice scanners (QR Reader and AI Scan): QR → form values, warnings, summary line.
import type { MemoScanResult } from "@/lib/ai.functions";
import { amount, totalsWarning, validInvoiceDate, validVat } from "@/lib/invoice-checks";

export type MemoScanCompany = { k: string; n: string; a?: string; v?: string };
export type { MemoScanResult };

const digitsOnly = (v: string | undefined | null) => String(v ?? "").replace(/\D/g, "");

type QrPart = Omit<MemoScanResult, "invoice_no" | "by">;
/**
 * ZATCA QR fields → scan result (exact values; tagged "QR" in the form).
 * Only values that are really there and pass the checks are set; everything else stays null,
 * so a QR never wipes a good value read by AI. QR dates are local time as printed (often wrongly marked "Z"), never shifted.
 */
export function qrResult(q: any, companies: MemoScanCompany[]): QrPart {
  const vat = validVat(q[2]);
  const co = vat ? companies.find((c) => digitsOnly(c.v) === vat) : undefined;
  const total = amount(q[4]);
  const vatAmt = amount(q[5]);
  const date = validInvoiceDate(q[3]);
  const before = total != null && vatAmt != null ? Math.round((total - vatAmt) * 100) / 100 : null;
  const from_qr = [co && "company", date && "invoice_date", total && "amount", vatAmt != null && "vat"].filter(Boolean) as string[];
  return {
    company_text: q[1] || null, company_key: co?.k ?? null, vat_number: vat,
    invoice_date: date, total_after_tax: total && total > 0 ? total : null, vat_amount: vatAmt,
    total_before_tax: before, item: null,
    seller: co ? null : { short_name: null, name_en: /[a-z]/i.test(q[1] ?? "") ? q[1] : null, name_ar: /[\u0600-\u06FF]/.test(q[1] ?? "") ? q[1] : null, cr_number: null, city: null, district: null, street: null, building_number: null, postal_code: null, phone: null },
    from_qr,
  };
}
/** Plain check of a finished result: warnings to show (never blocks). */
export function scanWarnings(r: MemoScanResult): string[] {
  const w: string[] = [];
  const t = totalsWarning(r.total_after_tax, r.total_before_tax, r.vat_amount); if (t) w.push(t);
  return w;
}

/** One short line describing what the memo said, shown under the button. */
export function memoSummary(r: MemoScanResult): string {
  const p: string[] = [];
  if (r.company_text) p.push(r.company_text);
  if (r.invoice_no) p.push(`Inv ${r.invoice_no}`);
  if (r.invoice_date) p.push(r.invoice_date);
  if (r.total_after_tax) p.push(`Total ${r.total_after_tax.toFixed(2)}`);
  return p.join(" · ");
}

