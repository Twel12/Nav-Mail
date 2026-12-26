import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dateGroup,
  formatLaterTime,
  formatPastTime,
  formatSize,
  initials,
  snippet,
} from "./format";

describe("dateGroup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17, 15));
  });

  afterEach(() => vi.useRealTimers());

  it.each([
    [new Date(2026, 11, 18, 8), "Upcoming"],
    [new Date(2026, 11, 17, 23), "Today"],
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

describe("formatPastTime", () => {
  const now = new Date(2026, 11, 16, 9, 40).getTime();
  const ago = (minutes: number) => formatPastTime(now - minutes * 60_000, now);

  it("counts minutes, then names the day", () => {
    expect(ago(0)).toBe("Just now");
    expect(ago(1)).toBe("1 minute ago");
    expect(ago(59)).toBe("59 minutes ago");
    expect(ago(120)).toMatch(/^Today, /);
    expect(ago(12 * 60)).toMatch(/^Yesterday, /);
    expect(ago(5 * 24 * 60)).toMatch(/^Dec 11, /);
  });
});

describe("formatLaterTime", () => {
  const now = new Date(2026, 11, 16, 9, 40).getTime();
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();

  it("says today or tomorrow when it is close", () => {
    expect(formatLaterTime(at(16, 12), now)).toMatch(/^today, /);
    expect(formatLaterTime(at(17, 8), now)).toMatch(/^tomorrow, /);
  });

  it("names the weekday within a week, then the date", () => {
    expect(formatLaterTime(at(19, 8), now)).toMatch(/^Saturday, /);
    expect(formatLaterTime(at(30, 8), now)).toMatch(/^Dec 30, /);
  });
});
