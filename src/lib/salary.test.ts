import { describe, expect, it } from "vitest";
import { salaryForPeriod } from "./salary";

describe("salaryForPeriod", () => {
  it("gives the same salary for every full month", () => {
    expect(salaryForPeriod(3000, "2026-01-01", "2026-01-31")).toBe(3000);
    expect(salaryForPeriod(3000, "2026-02-01", "2026-02-28")).toBe(3000);
    expect(salaryForPeriod(3000, "2026-01-01", "2026-12-31")).toBe(36000);
  });
  it("splits part months by that month's days", () => {
    expect(salaryForPeriod(3100, "2026-01-01", "2026-01-10")).toBe(1000);
    expect(salaryForPeriod(2800, "2026-01-31", "2026-02-14")).toBe(1490.32);
  });
});
