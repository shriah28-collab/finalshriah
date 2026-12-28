export type WalletSearchEntry = { txn_date: string; txn_type: string; category?: string | null; amount: number; notes?: string | null };
function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[\u09E6-\u09EF]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6))
    .trim()
    .toLowerCase();
}

export function matchesWalletEntry(entry: WalletSearchEntry, query: string | null | undefined, partyName: string | null = null): boolean {
  const needle = normalizeSearchText(query ?? "");
  if (needle === "") return true;
  const fields: Array<string | null | undefined> = [
    entry.txn_date,
    entry.txn_type,
    entry.category,
    Number.isFinite(entry.amount) ? String(entry.amount) : null,
    entry.notes,
    partyName,
  ];
  return fields.some(
    (field) => typeof field === "string" && normalizeSearchText(field).includes(needle),
  );
}
