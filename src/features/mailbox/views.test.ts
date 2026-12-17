import { describe, expect, it } from "vitest";
import { demoFolders, demoViews } from "@/features/demo/demoViews";
import { gmailFolders, gmailViews } from "@/features/gmail/gmailViews";
import { leo, makeMessage, makeThread, maya } from "@/test/fixtures";
import { homeViewFor, personView, viewSections } from "./views";

describe("viewSections", () => {
  it("hides the labels section when there are no labels", () => {
    const sections = viewSections({ views: demoViews, folders: demoFolders, labels: [] });
    expect(sections.map((s) => s.title)).toEqual(["Views", "Mailboxes"]);
  });

  it("turns labels into views", () => {
    const sections = viewSections({
      views: demoViews,
      folders: demoFolders,
      labels: [{ id: "L1", name: "Work", color: "blue" }],
    });
    const work = sections[2].views[0];
    expect(work.matches(makeThread({ labels: ["L1"] }))).toBe(true);
    expect(work.matches(makeThread({ labels: ["L1"], folder: "trash" }))).toBe(false);
    expect(work.matches(makeThread({ labels: ["L1"], folder: "spam" }))).toBe(false);
  });
});

describe("personView", () => {
  it("shows threads involving the person outside trash and spam", () => {
    const view = personView({ name: "Maya Chen", email: "MAYA@example.com" });
    const withLeo = makeThread({ messages: [makeMessage({ from: leo, to: [leo] })] });
    const ccMaya = makeThread({ messages: [makeMessage({ from: leo, cc: [maya] })] });
    expect(view.name).toBe("Maya Chen");
    expect(view.matches(makeThread())).toBe(true);
    expect(view.matches(ccMaya)).toBe(true);
    expect(view.matches(withLeo)).toBe(false);
    expect(view.matches(makeThread({ folder: "spam" }))).toBe(false);
  });
});

describe("homeViewFor", () => {
  it("prefers the inbox, then folders", () => {
    const source = { views: gmailViews, folders: gmailFolders };
    expect(homeViewFor(makeThread(), source).id).toBe("inbox");
    expect(homeViewFor(makeThread({ folder: "archive", labels: ["SENT"] }), source).id).toBe(
      "sent",
    );
    expect(homeViewFor(makeThread({ folder: "trash" }), source).id).toBe("trash");
    expect(homeViewFor(makeThread({ folder: "spam", starred: true }), source).id).toBe("spam");
  });
});

describe("gmailViews", () => {
  it("maps categories to inbox views", () => {
    const updates = gmailViews.find((view) => view.id === "updates")!;
    expect(updates.matches(makeThread({ labels: ["CATEGORY_UPDATES"] }))).toBe(true);
    expect(updates.matches(makeThread({ labels: ["CATEGORY_UPDATES"], folder: "archive" }))).toBe(
      false,
    );
  });
});
