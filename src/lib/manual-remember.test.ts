import { describe, expect, it } from "vitest";
import { fillFixed } from "./manual-remember";

const row = (o: object) => ({ name: "TEST A", shopId: "s1", salary: "", iqama: "", phone: "", ...o });

describe("manual pay slip fixed details", () => {
  it("fills empty fields by name and shop, keeping typed ones", () => {
    const lists = [{ rows: [row({ name: "test  a", salary: "2200", phone: "99" })] }];
    expect(fillFixed(row({ phone: "05" }), lists)).toMatchObject({ salary: "2200", phone: "05" });
  });
  it("never takes another shop's employee with the same name", () => {
    const lists = [{ rows: [row({ salary: "2200" }), row({ shopId: "s2", salary: "900" })] }];
    expect(fillFixed(row({ shopId: "s2" }), lists).salary).toBe("900");
    expect(fillFixed(row({ shopId: "s3" }), lists).salary).toBe("");
    expect(fillFixed(row({ shopId: "" }), lists).salary).toBe("");
  });
});
