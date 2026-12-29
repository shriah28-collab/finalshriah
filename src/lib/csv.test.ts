import { describe, expect, it } from "vitest";
import { csvSafe } from "./csv";

describe("csvSafe", () => {
  it("disarms formulas and keeps numbers", () => {
    expect(csvSafe("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvSafe("@x")).toBe("'@x");
    expect(csvSafe(-12.5)).toBe("-12.5");
    expect(csvSafe("Rice")).toBe("Rice");
  });
});
