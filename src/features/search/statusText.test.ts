import { describe, expect, it } from "vitest";
import { statusText } from "./statusText";

const done = { searching: false, failed: [], more: false };

describe("statusText", () => {
  it("says it is searching until the search ends", () => {
    expect(statusText({ ...done, searching: true }, 0)).toBe("Searching all your mail…");
    expect(statusText({ ...done, searching: true }, 3)).toBe(
      "3 conversations so far, still searching…",
    );
  });

  it("counts what was found", () => {
    expect(statusText(done, 0)).toBe("No mail found");
    expect(statusText(done, 1)).toBe("1 conversation");
    expect(statusText({ ...done, more: true }, 40)).toMatch(/^Newest 40 conversations/);
  });

  it("does not report a failed search as finding nothing", () => {
    expect(statusText({ ...done, failed: ["sam@example.com"] }, 0)).toMatch(
      /^Couldn't search sam@example.com/,
    );
  });
});
