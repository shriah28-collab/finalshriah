export type LedgerPeriod = "today" | "yesterday" | "month" | "last-month" | "custom";

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** Calendar arithmetic uses date-only UTC values; callers supply the Riyadh business date. */
export function ledgerDateRange(period: LedgerPeriod, today: string, from: string, to: string): [string, string] {
  if (period === "custom") return [from, to];
  if (period === "today") return [today, today];
  if (period === "month") return [today.slice(0, 8) + "01", today];
  const date = new Date(today + "T00:00:00Z");
  if (period === "yesterday") {
    date.setUTCDate(date.getUTCDate() - 1);
    return [iso(date), iso(date)];
  }
  date.setUTCDate(1);
  date.setUTCDate(0);
  const last = iso(date);
  date.setUTCDate(1);
  return [iso(date), last];
}

/** Calendar widgets use local date objects, never serialize them through UTC. */
export function calendarDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

export function calendarDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function validLedgerDate(value: string, min?: string, max?: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && calendarDateString(calendarDate(value)) === value && (!min || value >= min) && (!max || value <= max);
}

export function displayLedgerDate(value: string): string {
  return value.split("-").reverse().join("/");
}