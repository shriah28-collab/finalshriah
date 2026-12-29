/** Spreadsheet programs run text starting with = + - @ as a formula; a leading quote keeps it as text. */
export function csvSafe(value: unknown): string {
  const s = String(value ?? "");
  return /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
}
