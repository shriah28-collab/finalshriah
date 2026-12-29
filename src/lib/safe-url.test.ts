import { describe, expect, it } from "vitest";
import { isHttpUrl } from "./safe-url";

describe("isHttpUrl", () => {
  it("allows web addresses only", () => {
    expect(isHttpUrl("https://shriah.shop/x")).toBe(true);
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl("data:text/html,x")).toBe(false);
    expect(isHttpUrl(null)).toBe(false);
  });
});
