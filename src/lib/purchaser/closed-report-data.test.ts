import { expect, test } from "vitest";
import { allReportRows, completedLedgers, eligiblePurchases, periodRange } from "./closed-report-data";
import type { Ledger, Purchase } from "./ledger-api";
const ledger = { id: "shared", status: "locked", lock_count: 2 } as Ledger;
const purchase = { id: "p", ledger_id: "shared", status: "valid", verification_status: "verified", amount_halalas: 100000 } as Purchase;
test("final verification alone does not qualify an open day", () => {
  expect(completedLedgers([{ ...ledger, status: "open" }], [{ ledger_id: "shared", version: 2 }])).toEqual([]);
});
test("reclosing includes only the current persisted closing version", () => {
  expect(completedLedgers([ledger], [{ ledger_id: "shared", version: 1 }])).toEqual([]);
  expect(completedLedgers([ledger], [{ ledger_id: "shared", version: 1 }, { ledger_id: "shared", version: 2 }])).toEqual([ledger]);
});
test("only valid verified purchases qualify and shared purchases count once", () => {
  const ps = eligiblePurchases([ledger], [purchase, purchase, { ...purchase, id: "pending", verification_status: "pending" }, { ...purchase, id: "rejected", verification_status: "rejected" }, { ...purchase, id: "void", status: "voided" }]);
  expect(ps.map((p) => p.id)).toEqual(["p"]);
  expect(ps.reduce((n, p) => n + p.amount_halalas, 0)).toBe(100000);
});
test("a closing with SAR 3000 remaining reports SAR 2000 purchases, not closing cash", () => {
  const snapshot = { ledger_id: "shared", version: 2, final_balance_halalas: 300000 };
  const closed = completedLedgers([ledger], [snapshot]);
  const rows = eligiblePurchases(closed, [{ ...purchase, amount_halalas: 200000 }]);
  expect(rows.reduce((sum, p) => sum + p.amount_halalas, 0)).toBe(200000);
});
test.each([ ["daily", "2026-10-20", "2026-10-20"], ["weekly", "2026-10-17", "2026-10-23"], ["monthly", "2026-10-01", "2026-10-31"], ["custom", "2026-10-19", "2026-10-21"] ] as const)("%s uses transaction business dates", (p, from, to) => {
  expect(periodRange(p, "2026-10-20", "2026-10-19", "2026-10-21")).toMatchObject({ from, to });
});
test("pagination fetches beyond the API default and propagates errors", async () => {
  const rows = Array.from({ length: 1201 }, (_, i) => i);
  expect(await allReportRows(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }))).toEqual(rows);
  await expect(allReportRows(async () => ({ data: null, error: new Error("denied") }))).rejects.toThrow("denied");
});