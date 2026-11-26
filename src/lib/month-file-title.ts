const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-11" -> "November 26 ShRiAh Erp GSheet" (one Google file per month). */
export function monthFileTitle(ym: string): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(ym);
  if (!m) throw new Error("Month must look like 2026-11");
  return `${MONTHS[Number(m[2]) - 1]} ${m[1].slice(2)} ShRiAh Erp GSheet`;
}
