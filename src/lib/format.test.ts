import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dateGroup, formatSize, initials, snippet } from "./format";

describe("dateGroup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17, 15));
  });

  afterEach(() => vi.useRealTimers());

  it.each([
    [new Date(2026, 11, 17, 1), "Today"],
    [new Date(2026, 11, 16, 23), "Yesterday"],
    [new Date(2026, 11, 12), "Last 7 days"],
    [new Date(2026, 11, 1), "Last 30 days"],
    [new Date(2026, 5, 1), "Older"],
  ])("puts %s in %s", (date, group) => {
    expect(dateGroup(date.getTime())).toBe(group);
  });
});

describe("initials", () => {
  it("uses the first and last name", () => {
    expect(initials("Maya Lin Chen")).toBe("MC");
  });

  it("uses one letter for a single name", () => {
    expect(initials("mom")).toBe("M");
  });
});

describe("snippet", () => {
  it("collapses whitespace and newlines", () => {
    expect(snippet("Hi there,\n\n  thanks!  ")).toBe("Hi there, thanks!");
  });
});

describe("formatSize", () => {
  it.each([
    [512, "512 B"],
    [2048, "2.0 KB"],
    [48210, "47 KB"],
    [5 * 1024 * 1024, "5.0 MB"],
    [1536 * 1024 * 1024, "1.5 GB"],
  ])("formats %i bytes as %s", (bytes, text) => {
    expect(formatSize(bytes)).toBe(text);
  });
});
