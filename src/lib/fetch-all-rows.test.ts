import { describe, it, expect } from "vitest";
import { fetchAllRows } from "./fetch-all-rows";
describe("fetchAllRows", () => {
  const rows = Array.from({ length: 2501 }, (_, id) => ({ id }));
  it("reads every page in stable order", async () => {
    const result = await fetchAllRows(() => ({ order: (key: string) => {
      expect(key).toBe("id");
      return { range: async (a: number, b: number) => ({ data: rows.slice(a, b + 1), error: null }) };
    }}));
    expect(result.data).toEqual(rows);
  });
  it("returns no partial data if a later page fails", async () => {
    const result = await fetchAllRows(() => ({ order: () => ({ range: async (a: number, b: number) =>
      a ? { data: null, error: { message: "failed" } } : { data: rows.slice(a, b + 1), error: null }
    }) }));
    expect(result.data).toBeNull();
    expect(result.error.message).toBe("failed");
  });
});
