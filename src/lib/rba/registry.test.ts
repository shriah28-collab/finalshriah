import { describe, expect, it } from "vitest";
import { pmEffective } from "./registry";

describe("Purchaser Management permission dependencies", () => {
  it("Create Cash Purchase does not work without View Daily Entries Tab", () => {
    expect(pmEffective(["view", "purchases.create_cash"], true).has("purchases.create_cash")).toBe(false);
  });
  it("Create Cash Purchase works when View Daily Entries Tab is on", () => {
    expect(pmEffective(["view", "daily.view", "purchases.create_cash"], true).has("purchases.create_cash")).toBe(true);
  });
  it("Bulk Verify needs View Verification Tab", () => {
    expect(pmEffective(["verification.bulk"], true).has("verification.bulk")).toBe(false);
  });
  it("View All stands alone and grants nothing else", () => {
    const eff = pmEffective(["view_all"], true);
    expect([...eff]).toEqual(["view_all"]);
  });
  it("Company list stays available for the purchase form without the Management tab", () => {
    expect(pmEffective(["companies.view"], true).has("companies.view")).toBe(true);
  });
});
