export type WalletSearchEntry = { txn_date: string; txn_type: string; category: string | null; amount: number; notes: string | null };
export function matchesWalletEntry(entry: WalletSearchEntry, query: string, partyName: string | null = null): boolean {
  const normalizedQuery = (query ?? "").trim().toLowerCase();
  if (!normalizedQuery) return true;

  return [entry.notes, entry.category, partyName].some((value) =>
    (value ?? "").toLowerCase().includes(normalizedQuery)
  );
}
