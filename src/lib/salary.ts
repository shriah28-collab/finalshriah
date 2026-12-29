/** Salary for a date range (YYYY-MM-DD, inclusive): a whole calendar month is exactly one monthly salary; part months are by that month's days. */
export function salaryForPeriod(monthly: number, from: string, to: string): number {
  const day = (s: string) => Date.parse(`${s}T00:00:00Z`);
  let months = 0;
  let [y, m] = from.split("-").map(Number);
  for (;;) {
    const first = Date.UTC(y, m - 1, 1);
    const last = Date.UTC(y, m, 0);
    if (first > day(to)) break;
    const covered = (Math.min(last, day(to)) - Math.max(first, day(from))) / 86_400_000 + 1;
    if (covered > 0) months += covered / new Date(last).getUTCDate();
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return Math.round(monthly * months * 100) / 100;
}
