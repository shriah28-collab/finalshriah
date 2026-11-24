// One place for "what date / month is it" — always Saudi Arabia time (Asia/Riyadh, UTC+3),
// no matter which timezone the phone or the server is in.
export const RIYADH_TZ = "Asia/Riyadh";

const dateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: RIYADH_TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** YYYY-MM-DD of the given moment in Riyadh. */
export function riyadhDateOf(d: Date | string | number = new Date()): string {
  return dateFmt.format(typeof d === "object" ? d : new Date(d));
}

/** Today's date (YYYY-MM-DD) in Riyadh. */
export function riyadhToday(): string {
  return riyadhDateOf(new Date());
}

/** YYYY-MM of today in Riyadh. */
export function riyadhMonth(): string {
  return riyadhToday().slice(0, 7);
}

/** Add days to a YYYY-MM-DD date string (calendar math, no timezone involved). */
export function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}

/** First day of the month of a YYYY-MM-DD date. */
export function monthStartYmd(ymd: string): string {
  return `${ymd.slice(0, 7)}-01`;
}

/** Time of day (HH:mm) in Riyadh. */
export function riyadhTimeOf(d: Date | string | number = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: RIYADH_TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(typeof d === "object" ? d : new Date(d));
}

/**
 * A Date whose LOCAL fields (getFullYear / getMonth / getDate / getDay) show today's Riyadh date, at midnight.
 * Lets older date-math code (which reads local fields) use Saudi time with a one-line change.
 */
export function riyadhMidnight(): Date {
  const [y, m, d] = riyadhToday().split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}
