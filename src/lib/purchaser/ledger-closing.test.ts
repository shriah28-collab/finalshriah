import { expect, test } from "vitest";
import { ledgerStatus, type Ledger } from "./ledger-api";
const ledger = { status: "open", business_date: "2026-10-20" } as Ledger;
const checked = { official: 300000, open_transfers: 0, open_returns: 0, rejected: 0, unverified: 0 };
test("SAR 3000 remaining after SAR 5000 received and SAR 2000 purchases permits closing", () => {
  expect(ledgerStatus(ledger, checked, "2026-10-20").key).toBe("ready");
});
test.each(["open_transfers", "open_returns", "rejected", "unverified"])("%s continues blocking closing with remaining cash", (key) => {
  expect(ledgerStatus(ledger, { ...checked, [key]: 1 }, "2026-10-20").key).not.toBe("ready");
});