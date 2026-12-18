import { riyadhMonth } from "@/lib/riyadh-time";
// Employee Wallet — shared types and export helpers.
// IMPORTANT: Wallet is purely a tracking module. It must NEVER affect
// company accounting (cash, shop position, invest, P&L, reports, etc.).

export type WalletKind = "expense" | "deposit";
export type WalletStatus = "pending" | "verified" | "rejected";

export type WalletRow = {
  id: string;
  employee_id: string;
  kind: WalletKind;
  status: WalletStatus;
  amount: number;
  category: string | null;
  note: string;
  txn_date: string;
  attachment_url: string | null;
  created_at?: string;
  created_by?: string | null;
};

export type WalletTotals = {
  deposit: number;
  expense: number;
  balance: number; // deposit - expense (positive = employee holds company money)
  depositMonth: number;
  expenseMonth: number;
};

export function computeWalletTotals(rows: WalletRow[]): WalletTotals {
  const monthPrefix = riyadhMonth();
  let d = 0, e = 0, dm = 0, em = 0;
  for (const r of rows) {
    // Pending deposits don't count towards the balance until verified.
    if (r.kind === "deposit") {
      if (r.status === "verified") {
        d += Number(r.amount);
        if (r.txn_date.startsWith(monthPrefix)) dm += Number(r.amount);
      }
    } else {
      // A rejected expense never counted: it was not accepted, so it must not reduce the balance.
      if (r.status === "rejected") continue;
      e += Number(r.amount);
      if (r.txn_date.startsWith(monthPrefix)) em += Number(r.amount);
    }
  }
  return { deposit: d, expense: e, balance: d - e, depositMonth: dm, expenseMonth: em };
}

export function walletRowsToSheet(rows: WalletRow[], nameLookup: (id: string) => string) {
  return rows.map((r) => ({
    Date: r.txn_date,
    Employee: nameLookup(r.employee_id),
    Type: r.kind === "deposit" ? "Deposit" : "Expense",
    Status: r.status,
    Category: r.category ?? "",
    Amount: Number(r.amount),
    Note: r.note,
    Attachment: r.attachment_url ?? "",
  }));
}

export function walletShareText(rows: WalletRow[], nameLookup: (id: string) => string) {
  const totals = computeWalletTotals(rows);
  const lines = [
    "*Employee Wallet Report*",
    `Generated: ${new Date().toLocaleString()}`,
    "",
    `Total Deposit: SAR ${totals.deposit.toFixed(2)}`,
    `Total Expense: SAR ${totals.expense.toFixed(2)}`,
    `Wallet Balance: SAR ${totals.balance.toFixed(2)}`,
    "",
    "Recent transactions:",
    ...rows.slice(0, 20).map(
      (r) =>
        `• ${r.txn_date} — ${nameLookup(r.employee_id)} — ${
          r.kind === "deposit" ? "Deposit" : "Expense"
        } — SAR ${Number(r.amount).toFixed(2)}${r.category ? ` (${r.category})` : ""}`,
    ),
  ];
  return lines.join("\n");
}

export async function shareWalletWhatsApp(rows: WalletRow[], nameLookup: (id: string) => string) {
  const text = walletShareText(rows, nameLookup);
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, "_blank");
}
