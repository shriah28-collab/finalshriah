import { describe, expect, it } from "vitest";
import { fillFixed, mergeFixed } from "./manual-remember";

const row = (o: object) => ({ id: "1", name: "TEST A", salary: "", iqama: "", phone: "", ...o });

describe("manual pay slip fixed details", () => {
  it("fills empty fields by name and keeps typed ones", () => {
    const out = fillFixed([row({ phone: "05" })], [{ rows: [row({ name: "test  a", salary: "2200", phone: "99" })] }]);
    expect(out[0]).toMatchObject({ salary: "2200", phone: "05" });
  });
  it("saves new values but never blanks or adds rows", () => {
    const stored = [row({ salary: "2200" })];
    expect(mergeFixed(stored, [row({}), row({ id: "2", salary: "1" })])).toBeNull();
    expect(mergeFixed(stored, [row({ salary: "2500" })])).toEqual([row({ salary: "2500" })]);
  });
});
