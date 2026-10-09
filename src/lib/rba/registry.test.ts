import { describe, expect, it } from "vitest";
import { pmEffective } from "./registry";
import { pmExportAccess } from "../purchaser/export-access";

describe("Purchaser Management permission dependencies", () => {
  it("Create Cash Purchase does not work without View Daily Entries Tab", () => {
    expect(pmEffective(["view", "purchases.create_cash"], true).has("purchases.create_cash")).toBe(false);
  });
  it("Create Cash Purchase works when View Daily Entries Tab is on", () => {
    expect(pmEffective(["view", "daily.view", "purchases.create_cash"], true).has("purchases.create_cash")).toBe(true);
  });
  it("Bulk Verify needs View Verification Tab", () => {
    expect(pmEffective(["verification.bulk"], true).has("verification.bulk")).toBe(false);
  });
  it("View All stands alone and grants nothing else", () => {
    const eff = pmEffective(["view_all"], true);
    expect([...eff]).toEqual(["view_all"]);
  });
  it("Company list stays available for the purchase form without the Management tab", () => {
    expect(pmEffective(["companies.view"], true).has("companies.view")).toBe(true);
  });
});

describe("Create Own Money Received", () => {
  it("works when View Daily Entries Tab is on", () => {
    expect(pmEffective(["view", "daily.view", "cash.create_own"], true).has("cash.create_own")).toBe(true);
  });
  it("is not granted by View All", () => {
    expect(pmEffective(["view_all"], true).has("cash.create_own")).toBe(false);
  });
});

describe("Shared statement export permissions", () => {
  it("PDF works from Daily Entries without History, View All or a purchaser assignment", () => {
    const keys = pmEffective(["view", "daily.view", "history.export_pdf"], true);
    expect(pmExportAccess(keys)).toMatchObject({ pdf: true, images: false });
  });
  it("image export works without granting PDF export", () => {
    expect(pmExportAccess(pmEffective(["view", "daily.view", "history.export_images"], true))).toMatchObject({ pdf: false, images: true });
  });
  it("both saved format keys allow both formats", () => {
    expect(pmExportAccess(["history.export_pdf", "history.export_images"])).toMatchObject({ pdf: true, images: true });
  });
  it("View All and viewing do not grant export", () => {
    expect(pmExportAccess(["view", "view_all", "daily.view"])).toMatchObject({ pdf: false, images: false, any: false });
  });
  it("individual export allows one entry only, not filtered bulk export", () => {
    const keys = ["daily.view", "daily.export_entry"];
    expect(pmExportAccess(keys, false, "entry").any).toBe(true);
    expect(pmExportAccess(keys).any).toBe(false);
  });
  it("Admin retains both formats", () => {
    expect(pmExportAccess([], true)).toMatchObject({ pdf: true, images: true });
  });
});
