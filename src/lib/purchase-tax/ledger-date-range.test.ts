import { describe, expect, it } from "vitest";
import { calendarDate, calendarDateString, ledgerDateRange, validLedgerDate } from "./ledger-date-range";

describe("Tax Ledger calendar presets", () => {
  it("selects all October on November 1, 2026, not the last 30 days", () => {
    expect(ledgerDateRange("last-month", "2026-11-01", "", "")).toEqual(["2026-10-01", "2026-10-31"]);
  });
  it("handles January to previous December", () => {
    expect(ledgerDateRange("last-month", "2027-01-15", "", "")).toEqual(["2026-12-01", "2026-12-31"]);
  });
  it("handles 28-day February", () => {
    expect(ledgerDateRange("last-month", "2026-03-01", "", "")).toEqual(["2026-02-01", "2026-02-28"]);
  });
  it("handles leap-year February", () => {
    expect(ledgerDateRange("last-month", "2028-03-31", "", "")).toEqual(["2028-02-01", "2028-02-29"]);
  });
  it("handles 30-day months", () => {
    expect(ledgerDateRange("last-month", "2026-05-31", "", "")).toEqual(["2026-04-01", "2026-04-30"]);
  });
  it("preserves Today", () => {
    expect(ledgerDateRange("today", "2026-11-01", "", "")).toEqual(["2026-11-01", "2026-11-01"]);
  });
  it("preserves Yesterday across a month boundary", () => {
    expect(ledgerDateRange("yesterday", "2026-11-01", "", "")).toEqual(["2026-10-31", "2026-10-31"]);
  });
  it("preserves This Month through the business date", () => {
    expect(ledgerDateRange("month", "2026-11-15", "", "")).toEqual(["2026-11-01", "2026-11-15"]);
  });
  it("retains Custom range regardless of the current business date", () => {
    expect(ledgerDateRange("custom", "2026-11-01", "2026-10-03", "2026-10-21")).toEqual(["2026-10-03", "2026-10-21"]);
  });
  it("rejects start dates after end dates", () => {
    expect(validLedgerDate("2026-10-22", undefined, "2026-10-21")).toBe(false);
    expect(validLedgerDate("2026-10-21", undefined, "2026-10-21")).toBe(true);
  });
  it("rejects end dates before the start or after today", () => {
    expect(validLedgerDate("2026-10-01", "2026-10-02", "2026-11-01")).toBe(false);
    expect(validLedgerDate("2026-11-02", "2026-10-02", "2026-11-01")).toBe(false);
  });
  it("roundtrips calendar dates without UTC shifts", () => {
    expect(calendarDateString(calendarDate("2026-11-01"))).toBe("2026-11-01");
  });
});