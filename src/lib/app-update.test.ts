import { describe, expect, it } from "vitest";
import { releaseNotes } from "./app-update";

describe("releaseNotes", () => {
  it("keeps only what changed", () => {
    expect(releaseNotes("Merge pull request #44 from x/y\n\nAhsan Account: Export PDF works")).toBe("Ahsan Account: Export PDF works");
    expect(releaseNotes("Merge pull request #43 from x/y\n\nTask #42 from App Automation")).toBe("");
  });
});
