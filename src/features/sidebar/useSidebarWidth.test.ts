import { describe, expect, it } from "vitest";
import { clampWidth, SIDEBAR_WIDTH } from "./useSidebarWidth";

describe("clampWidth", () => {
  it("keeps the sidebar within its limits", () => {
    expect(clampWidth(50)).toBe(SIDEBAR_WIDTH.min);
    expect(clampWidth(900)).toBe(SIDEBAR_WIDTH.max);
    expect(clampWidth(255.6)).toBe(256);
  });
});
