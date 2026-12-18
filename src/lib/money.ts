// Shared money helpers. SAR amounts are rounded to whole halalas (1 SAR = 100 halalas) in ONE place,
// so every screen adds, splits and compares money the same way (no 0.1 + 0.2 style drift).

/** SAR -> integer halalas. */
export const toHalala = (sar: number | string | null | undefined): number => {
  const n = Number(sar) || 0;
  // toPrecision(15) removes binary noise such as 1.005 * 100 = 100.49999999999999 before rounding half away from zero.
  const h = Number((Math.abs(n) * 100).toPrecision(15));
  return Math.sign(n) * Math.round(h) || 0;
};
/** Integer halalas -> SAR. */
export const fromHalala = (h: number): number => h / 100;
/** Round a SAR amount to 2 decimals (halala precision). */
export const round2 = (sar: number | string | null | undefined): number => fromHalala(toHalala(sar));
/** Exact sum of SAR amounts. */
export const sumSar = (values: Array<number | string | null | undefined>): number => fromHalala(values.reduce<number>((s, v) => s + toHalala(v), 0));
/** a - b, exact to the halala. */
export const diffSar = (a: number | string | null | undefined, b: number | string | null | undefined): number => fromHalala(toHalala(a) - toHalala(b));
/** True when two SAR amounts are the same halala. */
export const sameSar = (a: number | string | null | undefined, b: number | string | null | undefined): boolean => toHalala(a) === toHalala(b);
