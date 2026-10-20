import { describe, expect, it } from "vitest";
import { matchCompanies } from "./companies-dialog";

const c = (name: string, code: string | null = null) => ({ id: name, name, code, phone: null, description: null, is_active: true, created_at: "", updated_at: "", created_by: null, updated_by: null });
const list = [c("Almarai", "ALM001"), c("Almarai Trading", "ALM002"), c("Harafain")];

describe("company duplicate suggestions", () => {
  it("partial name, case-insensitive", () => expect(matchCompanies("alm", list).map((m) => m.company.name)).toEqual(["Almarai", "Almarai Trading"]));
  it("exact with extra spaces and caps is exact", () => expect(matchCompanies("  ALMARAI ", list)[0]).toMatchObject({ exact: true }));
  it("matches by code", () => expect(matchCompanies("alm002", list)[0].company.name).toBe("Almarai Trading"));
  it("close spelling is suggested but not exact", () => {
    const m = matchCompanies("Harafian", list);
    expect(m[0].company.name).toBe("Harafain");
    expect(m[0].exact).toBe(false);
  });
});
