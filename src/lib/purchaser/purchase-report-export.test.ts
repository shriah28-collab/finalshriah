import { test, expect } from "vitest";
import * as XLSX from "xlsx";
import { buildReportXlsx } from "@/lib/purchaser/purchase-report-export";
test("xlsx numeric totals", async () => {
  const { blob } = buildReportXlsx({ title: "T", type: "Company-wise", shop: "All Shops", period: "p", from: "2026-10-01", to: "2026-10-01", total: 125050, count: 2,
    head: ["Company", "Entries", "Valid"], body: [["A", 1, 100000], ["B", 1, 25050]], moneyCol: 2 });
  const wb = XLSX.read(new Uint8Array(await blob.arrayBuffer()));
  const ws = wb.Sheets.Report; const rows: any[] = XLSX.utils.sheet_to_json(ws, { header: 1 });
  expect(rows.at(-1)).toEqual(["Grand Total", "", 1250.5]);
  expect(rows[3][1]).toBe(1250.5);
});
