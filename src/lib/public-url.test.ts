import { describe, it, expect } from "vitest";
import { publicUrl } from "./public-url";

describe("publicUrl", () => {
  it("allows normal web addresses", () => {
    expect(publicUrl("https://fcm.googleapis.com/fcm/send/x")).toBe(true);
    expect(publicUrl("http://shop.example.com/a.jpg")).toBe(true);
  });
  it("blocks local and private addresses", () => {
    for (const u of ["http://localhost/", "http://127.1/", "http://2130706433/", "http://10.0.0.1/", "http://100.64.0.1/", "http://[::ffff:127.0.0.1]/", "file:///etc/passwd", "https://db.internal/"])
      expect(publicUrl(u), u).toBe(false);
  });
});
