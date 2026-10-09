import { describe, expect, it } from "vitest";
import { pmEffective } from "./registry";
import { pmExportAccess, pmShareName } from "../purchaser/export-access";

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

describe("Daily Entries Export & Sharing permissions", () => {
  it("Daily PDF works without History tab or View All", () => {
    const keys = pmEffective(["view", "daily.view", "daily_export.export_pdf"], true);
    expect(pmExportAccess(keys, false, "daily")).toMatchObject({ pdf: true, images: false, share: false });
  });
  it("Daily keys need View Daily Entries", () => {
    expect(pmExportAccess(pmEffective(["daily_export.export_pdf"], true), false, "daily").any).toBe(false);
  });
  it("Daily keys do not grant History export, and History keys do not grant Daily export", () => {
    expect(pmExportAccess(["daily.view", "daily_export.export_pdf"]).pdf).toBe(false);
    expect(pmExportAccess(["daily.view", "history.export_pdf"], false, "daily").pdf).toBe(false);
  });
  it("Share Filtered Statement is separate from formats", () => {
    expect(pmExportAccess(["daily.view", "daily_export.export_images", "daily_export.share_statement"], false, "daily")).toMatchObject({ images: true, pdf: false, share: true });
  });
  it("multi-role union grants both formats", () => {
    const union = [...["daily.view", "daily_export.export_pdf"], ...["daily.view", "daily_export.export_images"]];
    expect(pmExportAccess(union, false, "daily")).toMatchObject({ pdf: true, images: true });
  });
});

describe("Shared statement export permissions", () => {
  it("History PDF works without View All", () => {
    const keys = pmEffective(["view", "history.view", "history.export_pdf"], true);
    expect(pmExportAccess(keys)).toMatchObject({ pdf: true, images: false });
  });
  it("image export works without granting PDF export", () => {
    expect(pmExportAccess(pmEffective(["view", "history.view", "history.export_images"], true))).toMatchObject({ pdf: false, images: true });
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

describe("Share file naming", () => {
  it("uses shop and business date", () => { expect(pmShareName("Azzouz", "2026-10-08")).toBe("Azzouz Purchase 8-10-26"); });
  it("multiple shops and ranges", () => { expect(pmShareName("", "2026-10-08", "2026-10-09")).toBe("All Shops Purchase 8-10-26 to 9-10-26"); });
});

import { pickHeaderShop } from "../purchaser/header-shop";
describe("Header shop selection", () => {
  it("restores a saved shop that is still authorized", () => { expect(pickHeaderShop("b", ["a", "b"])).toBe("b"); });
  it("drops a saved shop that is no longer authorized", () => { expect(pickHeaderShop("x", ["a", "b"])).toBe("a"); });
  it("no shops gives no selection", () => { expect(pickHeaderShop("x", [])).toBe(""); });
});
