import { describe, expect, it, vi } from "vitest";
import {
  bySupplier, changedFields, cheapestFirst, computeSummary, loadProductSummaries,
  newestFirst, viewRecords, withDeltas, type PCRecord,
} from "./queries";

const fixture = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/entry-rules", () => ({ requireDeleteReason: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => {
  const query = {
    select: () => query,
    in: () => query,
    order: () => query,
    range: (start: number, end: number) => ({ data: fixture.rows.slice(start, end + 1) }),
  };
  return { supabase: { from: () => query } };
});

function record(id: string, price: number): PCRecord {
  return {
    id, product_id: "p", supplier_name: "Alpha", price_unit: "ctn",
    record_date: "2026-12-20", created_at: "2026-12-20T01:00:0" + id + "Z",
    market_name: null, purchase_price: price, selling_price: null,
    offer_price: null, notes: null, image_url: null,
  };
}

describe("Price Compare", () => {
  it("keeps UI, PDF and Excel in the same order for same-day prices", () => {
    const rows = [record("2", 30), record("3", 18), record("1", 24)];
    expect([...rows].sort(newestFirst)[0].purchase_price).toBe(18);
    expect(computeSummary(rows, 36)).toMatchObject({
      currentPurchase: 18, lastPurchase: 30, currentSell: 36, average: 24,
    });
    expect(bySupplier(rows)[0].last).toBe(18);
    expect(withDeltas(rows)[0]).toMatchObject({ purchase_price: 18, prev: 30, delta: -12 });
    expect(newestFirst(rows[0], rows[0])).toBe(0);
  });

  it("uses one winning row across a page boundary for tied prices", async () => {
    const earlier = record("1", 24);
    const later = { ...record("2", 24), supplier_name: "Beta", record_date: "2026-12-21" };
    fixture.rows = [earlier, ...Array(999).fill(record("3", 31)), later];
    expect((await loadProductSummaries(["p"])).get("p")).toMatchObject({
      lowest: 24, lowestCompany: "Beta", lowestCompanyLastDate: "2026-12-21", records: 1001,
    });
    expect([earlier, later].sort(cheapestFirst)[0]).toBe(later);
  });

  it("keeps unknown pack prices separate and converts a known pack", () => {
    const piece = { ...record("1", 2), price_unit: "pc" as const };
    expect(viewRecords([piece], null, "ctn")[0].unit_off).toBe(true);
    expect(viewRecords([piece], 12, "ctn")[0].purchase_price).toBe(24);
  });

  it("sends only edited fields and respects deliberate clears", () => {
    const row = { ...record("1", 24), notes: "Keep", selling_price: 34, image_url: "memo" };
    expect(changedFields(row, { purchase_price: 24 })).toEqual({});
    expect(changedFields(row, { purchase_price: 18, image_url: null })).toEqual({ purchase_price: 18, image_url: null });
  });
});
