import { describe, expect, it } from "vitest";
import { COLUMNS, columnValue, defaultReportConfig, enumLabel, normalizeReportConfig, reportColumnBands, reportGroups, reportOrientation, initialReportTemplate, recoverableVatDisplay, DEFAULT_TEMPLATE_NAME, supplierName, validateReportConfig } from "./report-config";
import { summarizeStatement, type LedgerStatementRow } from "./ledger-statement-data";
const row = (p: Partial<LedgerStatementRow> = {}): LedgerStatementRow => ({ id: "a", entry_type: "purchase", status: "verified", company_id: "s1", entry_date: "2026-10-31", shop_id: "shop1", shop_name: "Azzouz", created_by: "user1", purchaser_name: "Mohan", net_halalas: 10000, vat_halalas: 1500, gross_halalas: 11500, vat_treatment: "standard", classification: "domestic", recoverable: true, payment_type: "cash", invoice_no: "INV-1", notes: null, created_at: "2026-10-31T07:20:00Z", purchaser_companies: { name: "Supplier", legal_name: "Supplier Legal", arabic_name: "المورد" }, ...p });
describe("presentation-only report configuration", () => {
  it("defaults to English A4 landscape supplier grouping and exactly the eight requested columns", () => { expect(defaultReportConfig()).toMatchObject({ language: "en", pageSize: "a4", orientation: "landscape", sorting: "oldest", grouping: "supplier", columns: ["date", "invoice", "supplier", "vatNumber", "net", "rate", "vat", "gross"], sections: ["business", "period", "financial", "details", "treatments", "reconciliation", "grand", "footer"], subtotals: true }); });
  it("requires at least one column when details are enabled", () => { expect(validateReportConfig({ ...defaultReportConfig(), columns: [] })).toBeTruthy(); });
  it("accepts summary-only without columns but refuses decorative-only sections", () => { expect(validateReportConfig({ ...defaultReportConfig(), sections: ["financial"], columns: [] })).toBeNull(); expect(validateReportConfig({ ...defaultReportConfig(), sections: ["business", "period", "footer"] })).toBeTruthy(); });
  it("preserves exact column order and omits unknown fields from templates", () => { expect(normalizeReportConfig({ columns: ["gross", "invoice", "vat", "unknown", "gross"] }).columns).toEqual(["gross", "invoice", "vat"]); });
  it("groups supplier name variations by ID without changing source", () => { const a = row(), b = row({ id: "b", purchaser_companies: { name: "Other spelling" } }); const groups = reportGroups([a, b, a], defaultReportConfig()); expect(groups).toHaveLength(1); expect(groups[0].rows).toHaveLength(2); expect(a.purchaser_companies?.name).toBe("Supplier"); });
  it("uses separate supplier IDs even when names match", () => { expect(reportGroups([row(), row({ id: "b", company_id: "s2" })], defaultReportConfig())).toHaveLength(2); });
  it("groups by stored date", () => { expect(reportGroups([row(), row({ id: "b", entry_date: "2026-10-30" })], { ...defaultReportConfig(), grouping: "date" }).map(g => g.key)).toEqual(["2026-10-30", "2026-10-31"]); });
  it("groups shops by central IDs", () => { expect(reportGroups([row(), row({ id: "b", shop_id: "shop2", shop_name: "Azzouz" })], { ...defaultReportConfig(), grouping: "shop" }).map(g => g.key)).toEqual(["shop1", "shop2"]); });
  it("uses one continuous group without grouping", () => { expect(reportGroups([row(), row({ id: "b", company_id: "s2" })], { ...defaultReportConfig(), grouping: "none" })).toHaveLength(1); });
  it("sorts highest purchase amount within groups", () => { expect(reportGroups([row(), row({ id: "b", gross_halalas: 23000 })], { ...defaultReportConfig(), sorting: "gross" })[0].rows.map(r => r.id)).toEqual(["b", "a"]); });
  it("sorts oldest dates", () => { expect(reportGroups([row(), row({ id: "b", entry_date: "2026-10-01" })], { ...defaultReportConfig(), sorting: "oldest" })[0].rows.map(r => r.id)).toEqual(["b", "a"]); });
  it("keeps full filtered totals independent of selected columns", () => { const rows = [row(), row({ id: "b" })], c = { ...defaultReportConfig(), columns: ["invoice"] as const }; expect(summarizeStatement(reportGroups(rows, { ...c, columns: [...c.columns] }).flatMap(g => g.rows)).totals).toMatchObject({ net: 20000, vat: 3000, gross: 23000 }); });
  it("uses stored Arabic supplier identity without translating English names", () => { expect(supplierName(row(), "ar")).toBe("المورد"); expect(supplierName(row({ purchaser_companies: { name: "Al Example LLC" } }), "ar")).toBe("Al Example LLC"); });
  it("shows bilingual supplier names and VAT labels side by side", () => {
    expect(supplierName(row(), "bi")).toBe("Supplier Legal | المورد");
    expect(enumLabel("standard", "bi")).toBe("Standard-rated | خاضع للنسبة الأساسية");
    expect(enumLabel("exempt", "bi")).toBe("Exempt | معفى");
    expect(supplierName(row(), "en")).toBe("Supplier Legal");
  });
  it("never fabricates unavailable CR or supplier VAT", () => { expect(columnValue("cr", row(), "en")).toBe("Unavailable"); expect(columnValue("vatNumber", row(), "en")).toBe("Unavailable"); });
  it("preserves original saved VAT identifiers instead of supplier master VAT", () => { expect(columnValue("vatNumber", row({ supplier_vat_no: "300000000030003", purchaser_companies: { name: "Supplier", vat_number: "different" } }), "ar")).toBe("300000000030003"); });
  it("reuses saved cash bank due with no VAT recalculation", () => { const r = row({ cash_paid_halalas: 2000, bank_paid_halalas: 3000, outstanding_due_halalas: 6500 }); expect(["cash", "bank", "due", "vat"].map(id => columnValue(id as "cash" | "bank" | "due" | "vat", r, "en"))).toEqual(["20.00", "30.00", "65.00", "15.00"]); });
  it("bands all columns in exactly selected order rather than shrinking fonts", () => { const c = { ...defaultReportConfig(), columns: COLUMNS.map(x => x[0]) }; expect(reportColumnBands(c).length).toBeGreaterThan(1); expect(reportColumnBands(c).flat()).toEqual(c.columns); });
  it("auto chooses landscape for default detail columns, honors portrait", () => { expect(reportOrientation(defaultReportConfig())).toBe("landscape"); expect(reportOrientation({ ...defaultReportConfig(), orientation: "portrait" })).toBe("portrait"); expect(reportOrientation({ ...defaultReportConfig(), orientation: "auto", columns: ["invoice"] })).toBe("portrait"); });
});
describe("Saudi VAT Ledger fallback and recoverability", () => {
  it("loads the named built-in default when no user default is saved", () => { expect(initialReportTemplate([])).toEqual({ config: defaultReportConfig(), selected: "", name: "Saudi Purchase VAT Ledger" }); });
  it("preserves an explicitly saved default without mutating it", () => {
    const saved = { id: "private", name: "My portrait", is_default: true, configuration: { ...defaultReportConfig(), language: "ar", orientation: "portrait", sorting: "newest", sections: ["details"], columns: ["invoice"] } };
    const before = JSON.stringify(saved); expect(initialReportTemplate([saved]).config).toMatchObject({ language: "ar", orientation: "portrait", sorting: "newest", sections: ["details"], columns: ["invoice"] }); expect(JSON.stringify(saved)).toBe(before);
  });
  it("restoring built-in defaults creates fresh configuration without touching saved templates", () => { const changed = defaultReportConfig(); changed.columns.pop(); changed.sections.length = 0; expect(defaultReportConfig().columns).toHaveLength(8); expect(defaultReportConfig().sections).toContain("reconciliation"); expect(DEFAULT_TEMPLATE_NAME).toBe("Saudi Purchase VAT Ledger"); });
  it("shows Not Assessed for unassessed VAT rather than invented recoverability", () => { expect(recoverableVatDisplay([row({ recoverable: null })], "en")).toBe("Not Assessed"); });
  it("discloses incomplete assessment even when some VAT is known recoverable", () => { expect(recoverableVatDisplay([row(), row({ id: "pending", recoverable: null })], "en")).toBe("Not Assessed"); });
  it("uses saved assessed recoverability, including nonrecoverable zero", () => { expect(recoverableVatDisplay([row()], "en")).toBe("15.00"); expect(recoverableVatDisplay([row({ recoverable: false })], "en")).toBe("0.00"); });
});
