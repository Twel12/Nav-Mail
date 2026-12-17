import { describe, expect, it } from "vitest";
import { removeSlashQuery, slashQuery, slashTriggered } from "./slash";

describe("slashTriggered", () => {
  it("opens at the start of a line or after a space", () => {
    expect(slashTriggered("/", 1)).toBe(true);
    expect(slashTriggered("hi /", 4)).toBe(true);
  });

  it("does not open inside a word", () => {
    expect(slashTriggered("and/or", 4)).toBe(false);
  });
});

describe("slashQuery", () => {
  it("reads the text typed after the slash", () => {
    expect(slashQuery("hi /head", 3, 8)).toBe("head");
  });

  it("closes when the slash is deleted or a space is typed", () => {
    expect(slashQuery("hi ", 3, 3)).toBeNull();
    expect(slashQuery("/to do", 0, 6)).toBeNull();
  });
});

describe("removeSlashQuery", () => {
  it("removes the slash and the query", () => {
    expect(removeSlashQuery("hi /head there", 3, "head")).toBe("hi  there");
  });
});
