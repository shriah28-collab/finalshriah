/** Returns the VAT (15%) contained in a VAT-inclusive SAR amount. */
export function vatFromInclusive(gross: number): number {
  return Math.round(gross * 0.15 * 100) / 100;
}
