import { describe, expect, it } from "vitest";
import { shopModeOn } from "./shared-ledger-panel";

const r = (mode: "shared" | "separate", effective_from: string, created_at = "2026-01-01") => ({ shop_id: "A", mode, effective_from, created_at });

describe("shop ledger mode", () => {
  it("defaults to separate", () => expect(shopModeOn([], "A", "2026-10-09").shared).toBe(false));
  it("shared applies from its effective date only", () => {
    const rows = [r("shared", "2026-10-10")];
    expect(shopModeOn(rows, "A", "2026-10-09").shared).toBe(false);
    expect(shopModeOn(rows, "A", "2026-10-10").shared).toBe(true);
  });
  it("latest change wins", () => {
    const rows = [r("shared", "2026-10-01"), r("separate", "2026-10-05")];
    expect(shopModeOn(rows, "A", "2026-10-06").shared).toBe(false);
  });
});
