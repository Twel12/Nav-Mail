import { describe, expect, it } from "vitest";
import { demoFolders, demoViews } from "@/features/demo/demoViews";
import { gmailFolders, gmailViews } from "@/features/gmail/gmailViews";
import { makeThread } from "@/test/fixtures";
import { homeViewFor, viewSections } from "./views";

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
