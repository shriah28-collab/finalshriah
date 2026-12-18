import { describe, it, expect } from "vitest";
import { toHalala, round2, sumSar, diffSar, sameSar } from "./money";
describe("money helpers", () => {
  it("adds without floating point drift", () => { expect(0.1 + 0.2).not.toBe(0.3); expect(sumSar([0.1, 0.2])).toBe(0.3); });
  it("rounds to the halala", () => { expect(round2(1.005)).toBe(1.01); expect(round2("10.004")).toBe(10); expect(toHalala(10)).toBe(1000); });
  it("handles empty and bad input", () => { expect(round2(null)).toBe(0); expect(sumSar([])).toBe(0); expect(round2("abc")).toBe(0); });
  it("subtracts and compares exactly", () => { expect(diffSar(100.1, 100)).toBe(0.1); expect(sameSar(0.1 + 0.2, 0.3)).toBe(true); });
  it("rounds negatives symmetrically", () => { expect(round2(-1.005)).toBe(-1.01); });
});
