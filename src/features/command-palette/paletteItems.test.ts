import { describe, expect, it, vi } from "vitest";
import { makeMessage, makeThread, leo } from "@/test/fixtures";
import { paletteItems } from "./paletteItems";

const handlers = {
  onCompose: vi.fn(),
  onToggleTheme: vi.fn(),
  onSelectView: vi.fn(),
  onOpenThread: vi.fn(),
};

describe("paletteItems", () => {
  const roadmap = makeThread({ subject: "Roadmap review" });
  const lunch = makeThread({ subject: "Lunch", messages: [makeMessage({ from: leo })] });
  const trashed = makeThread({ subject: "Roadmap spam", folder: "trash" });
  const threads = [roadmap, lunch, trashed];

  it("finds emails by subject and skips trash", () => {
    const emails = paletteItems("roadmap", threads, [], handlers).filter(
      (item) => item.section === "Emails",
    );
    expect(emails.map((item) => item.key)).toEqual([roadmap.id]);
  });

  it("finds emails by sender", () => {
    const keys = paletteItems("leo", threads, [], handlers).map((item) => item.key);
    expect(keys).toContain(lunch.id);
  });

  it("filters commands by title", () => {
    const titles = paletteItems("new", [], [], handlers).map((item) => item.title);
    expect(titles).toEqual(["New message", "Newsletters"]);
  });

  it("shows actions and recent mail with no query", () => {
    const sections = new Set(paletteItems("", threads, [], handlers).map((item) => item.section));
    expect([...sections]).toEqual(["Actions", "Go to", "Recent"]);
  });
});
