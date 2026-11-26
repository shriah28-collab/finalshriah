import { expect, test } from "vitest";
import { monthFileTitle } from "./month-file-title";
test("month file names", () => {
  expect(monthFileTitle("2026-11")).toBe("November 26 ShRiAh Erp GSheet");
  expect(monthFileTitle("2026-12")).toBe("December 26 ShRiAh Erp GSheet");
  expect(monthFileTitle("2027-01")).toBe("January 27 ShRiAh Erp GSheet");
  expect(() => monthFileTitle("2026-13")).toThrow();
});
