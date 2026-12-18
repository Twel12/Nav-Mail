import { describe, expect, it } from "vitest";
import { canPreview } from "./files";

describe("canPreview", () => {
  it("opens PDFs and common images", () => {
    for (const type of ["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"]) {
      expect(canPreview(type)).toBe(true);
    }
  });

  it("saves everything else", () => {
    for (const type of ["application/zip", "text/html", "image/x-icon", "application/msword"]) {
      expect(canPreview(type)).toBe(false);
    }
  });
});
