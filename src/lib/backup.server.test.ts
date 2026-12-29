import { describe, expect, it } from "vitest";
import { gzipBackup, serviceHeaders } from "./backup.server";

describe("backup file", () => {
  it("streams to the same JSON shape", async () => {
    const tables = { a: Array.from({ length: 1201 }, (_, i) => ({ id: i, n: "বাংলা \"x\"" })), b: [], c: null };
    const expected = JSON.parse(JSON.stringify({ created_at: "t", manifest: { m: 1 }, tables }));
    const gz = await gzipBackup({ created_at: "t", manifest: { m: 1 } }, tables);
    const text = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip") as any)).text();
    expect(JSON.parse(text)).toEqual(expected);
  });
  it("does not send a new secret key as a bearer token", () => {
    expect(serviceHeaders("sb_secret_x")).toEqual({ apikey: "sb_secret_x" });
    expect(serviceHeaders("eyJ.a.b").Authorization).toBe("Bearer eyJ.a.b");
  });
});
