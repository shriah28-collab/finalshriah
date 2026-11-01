import { describe, expect, it } from "vitest";
import { COLUMNS, defaultReportConfig, type ColumnId, type ReportConfig } from "./report-config";
import { approximateMeasure, headerLabel, planLedgerTable, printableWidth } from "./smart-fit";
import type { LedgerStatementRow } from "./ledger-statement-data";

const row = (p: Partial<LedgerStatementRow> = {}): LedgerStatementRow => ({
  id: "a", entry_type: "purchase", status: "verified", company_id: "s1", entry_date: "2026-10-31", shop_id: "shop1", shop_name: "Azzouz",
  created_by: "user1", purchaser_name: "Mohan", net_halalas: 10000, vat_halalas: 1500, gross_halalas: 11500, vat_treatment: "standard",
  classification: "domestic", recoverable: true, payment_type: "cash", invoice_no: "INV-1", notes: null, vat_rate_bp: 1500, created_at: "2026-10-31T07:20:00Z",
  supplier_vat_no: "300000000000003", purchaser_companies: { name: "Supplier", legal_name: "Supplier Legal", arabic_name: "المورد" }, ...p,
});
const cfg = (patch: Partial<ReportConfig> = {}): ReportConfig => ({ ...defaultReportConfig(), ...patch });
const ALL = COLUMNS.map(c => c[0]);

describe("smart auto-fit column planning", () => {
  it("keeps the default eight columns on one A4 landscape table at a readable font", () => {
    const plan = planLedgerTable(cfg().columns, [row()], cfg(), approximateMeasure);
    expect(plan).toMatchObject({ pageSize: "a4", orientation: "landscape", layout: "table" });
    expect(plan.fontSize).toBeGreaterThanOrEqual(9);
    expect(plan.widths).toHaveLength(8);
  });
  it("fits five columns comfortably on A4 portrait when orientation is auto", () => {
    const plan = planLedgerTable(["date", "invoice", "net", "vat", "gross"], [row()], cfg({ orientation: "auto" }), approximateMeasure);
    expect(plan).toMatchObject({ pageSize: "a4", orientation: "portrait", layout: "table", fontSize: 10 });
  });
  it("switches auto orientation to landscape with a notice when portrait cannot fit", () => {
    const twelve: ColumnId[] = [...cfg().columns, "legal", "treatment", "classification", "payment"];
    const plan = planLedgerTable(twelve, [row()], cfg({ orientation: "auto" }), approximateMeasure);
    expect(plan.orientation).toBe("landscape");
    expect(plan.warning).toContain("Landscape");
  });
  it("never overrides a manually selected portrait orientation", () => {
    const plan = planLedgerTable(ALL, [row()], cfg({ orientation: "portrait" }), approximateMeasure);
    expect(plan.orientation).toBe("portrait");
    expect(plan.layout).toBe("multiline");
  });
  it("recommends A3 Landscape and uses multi-line layout when A4 cannot fit all columns", () => {
    const plan = planLedgerTable(ALL, [row()], cfg({ orientation: "landscape" }), approximateMeasure);
    expect(plan.layout).toBe("multiline");
    expect(plan.warning).toContain("A3 Landscape");
  });
  it("keeps all columns in one A3 landscape table when A3 is selected", () => {
    const plan = planLedgerTable(ALL, [row()], cfg({ pageSize: "a3", orientation: "landscape" }), approximateMeasure);
    expect(plan).toMatchObject({ pageSize: "a3", orientation: "landscape", layout: "table" });
    expect(plan.widths).toHaveLength(ALL.length);
    expect(plan.fontSize).toBeGreaterThanOrEqual(8);
  });
  it("never shrinks the table font below 8pt", () => {
    const wide = ALL.filter(id => id !== "notes");
    const plan = planLedgerTable(wide, [row()], cfg({ pageSize: "a3", orientation: "landscape" }), approximateMeasure);
    expect(plan.fontSize).toBeGreaterThanOrEqual(8);
  });
  it("assigns proportional widths that exactly fill the printable width", () => {
    const plan = planLedgerTable(cfg().columns, [row()], cfg(), approximateMeasure);
    const total = plan.widths.reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(printableWidth("a4", "landscape"), 5);
    const supplierIndex = cfg().columns.indexOf("supplier");
    const rateIndex = cfg().columns.indexOf("rate");
    expect(plan.widths[supplierIndex]).toBeGreaterThan(plan.widths[rateIndex]);
  });
  it("reserves enough width for a 15-digit Saudi VAT number so it is never truncated", () => {
    const longVat = row({ supplier_vat_no: "310122393500003" });
    const columns: ColumnId[] = ["date", "vatNumber", "gross"];
    const plan = planLedgerTable(columns, [longVat], cfg({ orientation: "auto" }), approximateMeasure);
    expect(plan.layout).toBe("table");
    const pad = 2 * 1.8 + 0.6;
    expect(plan.widths[1]).toBeGreaterThanOrEqual(approximateMeasure("310122393500003", plan.fontSize) + pad - 0.01);
  });
  it("wraps long supplier names instead of overflowing the page", () => {
    const longName = row({ purchaser_companies: { name: "Very Long International Trading Supplier Company With Many Words", legal_name: "Very Long International Trading Supplier Company With Many Words", arabic_name: "المورد" } });
    const plan = planLedgerTable(cfg().columns, [longName], cfg(), approximateMeasure);
    expect(plan.layout).toBe("table");
    expect(plan.widths.reduce((a, b) => a + b, 0)).toBeCloseTo(printableWidth("a4", "landscape"), 5);
  });
  it("uses short display labels without changing column meaning", () => {
    expect(headerLabel("net", "en")).toBe("Before VAT");
    expect(headerLabel("gross", "en")).toBe("After VAT");
    expect(headerLabel("vatNumber", "en")).toBe("VAT No.");
    expect(headerLabel("invoice", "en")).toBe("Invoice No.");
    expect(headerLabel("date", "en")).toBe("Date");
    expect(headerLabel("net", "bi")).toBe("Before VAT | قبل الضريبة");
    expect(headerLabel("date", "bi")).toBe("Date | التاريخ");
  });
});
