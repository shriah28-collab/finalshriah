import { describe, expect, it } from "vitest";
import { ALL_KEYS, RBA_PAGES } from "./registry";
import { computeAllowedPages, pageKeyFromPath } from "../page-access";

describe("Decommissioned workspace permissions", () => {
  it("Finance Workflow cannot be granted", () => {
    expect(ALL_KEYS.some((key) => key.startsWith("finance_workflow."))).toBe(false);
    expect(computeAllowedPages(["admin"], ["finance-workflow"])).not.toContain("finance-workflow");
    expect(pageKeyFromPath("/finance-workflow")).toBeNull();
  });
  it("Purchaser Management cannot be granted", () => {
    expect(ALL_KEYS.some((key) => key.startsWith("purchaser_mgmt."))).toBe(false);
    expect(computeAllowedPages(["viewer"], ["purchaser-management"])).not.toContain("purchaser-management");
    expect(pageKeyFromPath("/purchaser-management")).toBeNull();
  });
  it("Legacy cash pages cannot be granted", () => {
    expect(pageKeyFromPath("/cash-flow")).toBeNull();
    expect(pageKeyFromPath("/cash-custody")).toBeNull();
  });
  it("Active business modules keep their existing grants", () => {
    expect(computeAllowedPages(["admin"], [])).toEqual(expect.arrayContaining(["shop", "store-admin", "employees", "company-transactions"]));
    expect(RBA_PAGES.map((page) => page.key)).toEqual(expect.arrayContaining(["shop", "wholesale", "employees", "company_transactions"]));
  });
});
