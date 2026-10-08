// Purchaser Management money helpers — SAR only, stored as integer halalas. Do not use outside this module.
const fmt = new Intl.NumberFormat("en-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2, numberingSystem: "latn" } as Intl.NumberFormatOptions);

/** 125000 → "SAR 1,250.00" */
export function formatSAR(halalas: number | string | null | undefined): string {
  const n = Number(halalas ?? 0);
  const neg = n < 0;
  return `${neg ? "−" : ""}SAR ${fmt.format(Math.abs(n) / 100)}`;
}

/** "1,250.5" → 125050; returns null for invalid / more than 2 decimals / non-positive. */
export function parseSAR(input: string): number | null {
  const s = input.replace(/[,\s]/g, "").replace(/^SAR/i, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  const v = Number(w) * 100 + Number((f + "00").slice(0, 2));
  return Number.isSafeInteger(v) && v > 0 ? v : null;
}

export const PM_TZ = "Asia/Riyadh";

/** Today's business date (YYYY-MM-DD) in Asia/Riyadh. */
export function riyadhToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: PM_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function formatPmTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: PM_TZ, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
