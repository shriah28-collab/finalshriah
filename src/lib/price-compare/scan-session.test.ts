import { describe, expect, it } from "vitest";
import { EMPTY_SCAN, changeQty, removeCode, scanCode, scanCounts, undoLast, SCAN_COOLDOWN_MS } from "./scan-session";
import type { PCProduct } from "./queries";

const P = (id: string): PCProduct => ({ id, name: id, barcode: null, category: null, brand: null, unit: null, notes: null, image_url: null, sale_price: null, user_id: "u" });

describe("Multi Scan session", () => {
  it("counts matched and not-found barcodes separately", () => {
    let s = EMPTY_SCAN;
    s = scanCode(s, "111", P("a"), 0).state;
    s = scanCode(s, "222", null, 10_000).state;
    expect(scanCounts(s)).toEqual({ scanned: 2, matched: 1, notFound: 1 });
  });

  it("a barcode held in front of the camera is not added again during the cooldown", () => {
    let s = EMPTY_SCAN;
    const first = scanCode(s, "111", P("a"), 0);
    s = first.state;
    const again = scanCode(s, "111", P("a"), SCAN_COOLDOWN_MS - 1);
    expect(again.outcome).toBe("cooldown");
    expect(again.state.items[0].qty).toBe(1);
  });

  it("after the cooldown a repeat counts one more", () => {
    let s = scanCode(EMPTY_SCAN, "111", P("a"), 0).state;
    const r = scanCode(s, "111", P("a"), SCAN_COOLDOWN_MS + 1);
    expect(r.outcome).toBe("again");
    expect(r.state.items[0].qty).toBe(2);
  });

  it("undo takes back the last scan, and removes the item when it was the only one", () => {
    let s = scanCode(EMPTY_SCAN, "111", P("a"), 0).state;
    s = scanCode(s, "222", null, 10_000).state;
    s = undoLast(s);
    expect(s.items.map((i) => i.code)).toEqual(["111"]);
    s = undoLast(s);
    expect(s.items).toEqual([]);
  });

  it("qty can go up and down but never below 1; remove drops the item", () => {
    let s = scanCode(EMPTY_SCAN, "111", P("a"), 0).state;
    s = changeQty(s, "111", -1);
    expect(s.items[0].qty).toBe(1);
    s = changeQty(s, "111", 2);
    expect(s.items[0].qty).toBe(3);
    s = removeCode(s, "111");
    expect(s.items).toEqual([]);
  });

  it("keeps leading zeros of the barcode as text", () => {
    const s = scanCode(EMPTY_SCAN, "0012000004070", P("a"), 0).state;
    expect(s.items[0].code).toBe("0012000004070");
  });
});
