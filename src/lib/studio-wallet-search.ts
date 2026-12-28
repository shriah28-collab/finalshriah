export type WalletSearchEntry = { txn_date: string; txn_type: string; category: string | null; amount: number; notes: string | null };
export function matchesWalletEntry(entry: WalletSearchEntry, query: string, partyName: string | null = null): boolean {
  const normalize = (value: string | number | null | undefined): string =>
    String(value ?? "")
      .normalize("NFC")
      .toLowerCase()
      .replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6));

  const needle = normalize(query).trim();
  if (!needle) return true;

  return [
    entry.txn_date,
    entry.txn_type,
    entry.category,
    entry.amount,
    entry.notes,
    partyName,
  ].some(value => normalize(value).includes(needle));
}
