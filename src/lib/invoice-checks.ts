// Checks for values read from an invoice (QR or AI) before they go into a form.
// Shared by the phone (scan button) and the server (AI answer).

/** Saudi VAT number: 15 digits, starts and ends with 3. */
export function validVat(v: unknown): string | null {
  const d = String(v ?? "").replace(/\D/g, "");
  return /^3\d{13}3$/.test(d) ? d : null;
}

/** Today in Saudi time (UTC+3) as YYYY-MM-DD. */
export function riyadhTodayStr(now = new Date()): string {
  return new Date(now.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
}

/** A real calendar date, not in the future (Saudi time) and not older than 2 years. */
export function validInvoiceDate(v: unknown, today = riyadhTodayStr()): string | null {
  const m = String(v ?? "").match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null; // e.g. 2026-13-45
  const s = `${m[1]}-${m[2]}-${m[3]}`;
  const ty = Number(today.slice(0, 4));
  const oldest = `${ty - 2}${today.slice(4)}`;
  return s > today || s < oldest ? null : s;
}

/** Money amount ≥ 0 (0 is a real value, e.g. zero VAT); null when missing or unreadable. */
export function amount(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

export type VatKind = "standard" | "zero" | "mismatch" | "unknown";

/** What the VAT on the invoice says: 15 % (standard), 0 (zero-rated / exempt), or something that does not add up. */
export function vatKind(total: number | null, vat: number | null): VatKind {
  if (total == null || total <= 0 || vat == null) return "unknown";
  if (vat === 0) return "zero";
  const expected = Math.round((total * 15 / 115) * 100) / 100;
  return Math.abs(vat - expected) <= Math.max(1, total * 0.005) ? "standard" : "mismatch";
}

/** Before tax + VAT must equal the total (1 SAR allowed for rounding). Returns a warning or null. */
export function totalsWarning(total: number | null, before: number | null, vat: number | null): string | null {
  if (total == null || before == null || vat == null) return null;
  return Math.abs(before + vat - total) > 1 ? `Amounts do not add up: ${before.toFixed(2)} + VAT ${vat.toFixed(2)} ≠ ${total.toFixed(2)} — check the total` : null;
}
