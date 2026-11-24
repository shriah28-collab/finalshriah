import { describe, expect, it } from "vitest";
import { addDaysYmd, monthStartYmd, riyadhDateOf, riyadhTimeOf } from "./riyadh-time";

describe("riyadh-time", () => {
  it("uses the Saudi date after 21:00 UTC", () => {
    expect(riyadhDateOf(new Date("2026-11-24T22:30:00Z"))).toBe("2026-11-25");
    expect(riyadhDateOf(new Date("2026-11-24T20:59:00Z"))).toBe("2026-11-24");
  });
  it("formats the Saudi time of day", () => {
    expect(riyadhTimeOf(new Date("2026-11-24T22:30:00Z"))).toBe("01:30");
  });
  it("does calendar math on date strings", () => {
    expect(addDaysYmd("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDaysYmd("2026-12-31", 1)).toBe("2027-01-01");
    expect(monthStartYmd("2026-11-25")).toBe("2026-11-01");
  });
});
