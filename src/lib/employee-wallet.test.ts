import { describe, it, expect } from "vitest";
import { computeWalletTotals, type WalletRow } from "./employee-wallet";
const row = (kind: WalletRow["kind"], status: WalletRow["status"], amount: number): WalletRow => ({ id: Math.random().toString(), employee_id: "e", kind, status, amount, category: null, note: "", txn_date: "2026-01-01", attachment_url: null });
describe("employee wallet totals", () => {
  it("ignores rejected expenses and pending deposits", () => {
    const t = computeWalletTotals([row("deposit", "verified", 100), row("deposit", "pending", 50), row("expense", "verified", 30), row("expense", "pending", 10), row("expense", "rejected", 999)]);
    expect(t).toMatchObject({ deposit: 100, expense: 40, balance: 60 });
  });
});
