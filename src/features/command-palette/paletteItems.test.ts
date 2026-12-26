import { describe, expect, it, vi } from "vitest";
import { leo, makeMessage, makeThread, maya } from "@/test/fixtures";
import { demoViews } from "@/features/demo/demoViews";
import { paletteItems } from "./paletteItems";

const handlers = {
  onCompose: vi.fn(),
  onToggleTheme: vi.fn(),
  onOpenSettings: vi.fn(),
  onShowShortcuts: vi.fn(),
  unreadOnly: false,
  onToggleUnreadOnly: vi.fn(),
  onSync: vi.fn(),
  onSelectView: vi.fn(),
  onSelectPerson: vi.fn(),
  onSearch: vi.fn(),
  onOpenThread: vi.fn(),
};

describe("paletteItems", () => {
  const roadmap = makeThread({ subject: "Roadmap review" });
  const lunch = makeThread({ subject: "Lunch", messages: [makeMessage({ from: leo })] });
  const trashed = makeThread({ subject: "Roadmap spam", folder: "trash" });
  const threads = [roadmap, lunch, trashed];

  it("finds emails by subject and skips trash", () => {
    const emails = paletteItems("roadmap", threads, [], demoViews, [], handlers).filter(
      (item) => item.section === "Emails",
    );
    expect(emails.map((item) => item.key)).toEqual([roadmap.id]);
  });

  it("lists emails the server found even when the cached text does not match", () => {
    const keys = paletteItems("invoice", threads, [lunch.id], demoViews, [], handlers).map(
      (item) => item.key,
    );
    expect(keys).toEqual(["search", lunch.id]);
  });

  it("finds emails by sender", () => {
    const keys = paletteItems("leo", threads, [], demoViews, [], handlers).map((item) => item.key);
    expect(keys).toContain(lunch.id);
  });

  it("filters commands by title", () => {
    const titles = paletteItems("new", [], [], demoViews, [], handlers).map((item) => item.title);
    expect(titles).toEqual(["New message", "Newsletters", "See all mail for “new”"]);
  });

  it("offers adding an account only when the backend supports it", () => {
    const titles = (onAddAccount?: () => void) =>
      paletteItems("add", [], [], [], [], { ...handlers, onAddAccount }).map((item) => item.title);
    expect(titles()).toEqual(["See all mail for “add”"]);
    expect(titles(vi.fn())).toEqual(["Add account", "See all mail for “add”"]);
  });

  it("searches on Enter unless the text starts a command's name", () => {
    const first = (query: string) => paletteItems(query, [], [], [], [], handlers)[0];
    expect(first("settings").key).toBe("settings");
    expect(first("mail").key).toBe("search");
    first(" Kotak ").run();
    expect(handlers.onSearch).toHaveBeenCalledWith("Kotak");
  });

  it("switches between unread and all mail", () => {
    const title = (unreadOnly: boolean) =>
      paletteItems("", [], [], [], [], { ...handlers, unreadOnly }).find(
        (item) => item.key === "unread",
      )!.title;
    expect(title(false)).toBe("Show unread only");
    expect(title(true)).toBe("Show all mail");
  });

  it("finds people by name or email", () => {
    const people = (query: string) =>
      paletteItems(query, [], [], [], [maya, leo], handlers)
        .filter((item) => item.section === "People")
        .map((item) => item.title);
    expect(people("maya")).toEqual(["Maya Chen"]);
    expect(people("leo@")).toEqual(["Leo Okafor"]);
    expect(people("example")).toEqual([]);
    expect(people("")).toEqual([]);
  });

  it("selects a person", () => {
    const items = paletteItems("maya", [], [], [], [maya], handlers);
    items.find((item) => item.section === "People")!.run();
    expect(handlers.onSelectPerson).toHaveBeenCalledWith(maya);
  });

  it("shows actions and recent mail with no query", () => {
    const sections = new Set(
      paletteItems("", threads, [], demoViews, [], handlers).map((item) => item.section),
    );
    expect([...sections]).toEqual(["Actions", "Go to", "Recent"]);
  });
});
