import { describe, expect, it } from "vitest";
import { areaOf, needsRefresh } from "./use-auto-refresh";

describe("refresh scope", () => {
  it("a sale by someone else leaves vault and price compare alone", () => {
    const changed = new Set([areaOf("shop_sales")]);
    expect(needsRefresh(["admin-sales"], changed)).toBe(true);
    expect(needsRefresh(["pt", "balance"], changed)).toBe(true);
    expect(needsRefresh(["vault", "docs"], changed)).toBe(false);
    expect(needsRefresh(["pc-landing-products"], changed)).toBe(false);
  });
  it("a price compare change refreshes only price compare", () => {
    const changed = new Set([areaOf("price_compare_records")]);
    expect(needsRefresh(["price-compare"], changed)).toBe(true);
    expect(needsRefresh(["dashboard"], changed)).toBe(false);
  });
});
