export type WalletSearchEntry = { txn_date: string; txn_type: string; category: string | null; amount: number; notes: string | null };
function normalizeSearchText(value: string): string {
  return value
    .normalize("NFC")
    .replace(/[\u09E6-\u09EF]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6))
    .toLowerCase()
    .trim();
}

function walletSearchValues(entry: WalletSearchEntry, partyName: string | null): string[] {
  const raw: Array<string | null | undefined> = [
    entry.txn_date,
    entry.txn_type,
    entry.category,
    Number.isFinite(entry.amount) ? String(entry.amount) : null,
    Number.isFinite(entry.amount) ? entry.amount.toFixed(2) : null,
    entry.notes,
    partyName,
  ];
  return raw
    .filter((v): v is string => typeof v === "string" && v.length > 0)
    .map(normalizeSearchText);
}

export function matchesWalletEntry(entry: WalletSearchEntry, query: string, partyName: string | null = null): boolean {
  const q = normalizeSearchText(query);
  if (q === "") return true;
  return walletSearchValues(entry, partyName).some((value) => value.includes(q));
}
