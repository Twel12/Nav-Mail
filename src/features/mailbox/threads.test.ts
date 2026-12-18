import { describe, expect, it } from "vitest";
import { account, makeMessage, makeThread } from "@/test/fixtures";
import type { Category } from "@/types/mail";
import {
  categoryOf,
  changeBack,
  createSentThread,
  needsBodies,
  sentBy,
  stateOf,
  withCategory,
} from "./threads";

const draft = {
  to: "sam@example.com",
  cc: "",
  bcc: "",
  subject: "Hi",
  body: "Hey\n\nthere",
  html: "",
  attachments: [],
};

describe("createSentThread", () => {
  it("files the draft under sent with a snippet and body", () => {
    const thread = createSentThread(draft, account);
    expect(thread.folder).toBe("sent");
    expect(thread.messages[0]).toMatchObject({
      from: account,
      snippet: "Hey there",
      body: { text: "Hey\n\nthere", html: null, attachments: [] },
    });
  });

  it("addresses the message to every recipient", () => {
    const thread = createSentThread(
      { ...draft, to: "Sam <sam@example.com>", cc: "leo@example.com", bcc: "boss@example.com" },
      account,
    );
    expect(thread.messages[0]).toMatchObject({
      to: [{ name: "Sam", email: "sam@example.com" }],
      cc: [{ name: "leo@example.com", email: "leo@example.com" }],
      bcc: [{ name: "boss@example.com", email: "boss@example.com" }],
    });
  });

  it("uses a placeholder for an empty subject", () => {
    const thread = createSentThread({ ...draft, subject: "", body: "" }, account);
    expect(thread.subject).toBe("(no subject)");
  });
});

describe("needsBodies", () => {
  it("is true when any message has not been loaded", () => {
    expect(needsBodies(makeThread())).toBe(false);
    expect(needsBodies(makeThread({ messages: [makeMessage({ body: undefined })] }))).toBe(true);
  });
});

describe("createMessage with attachments", () => {
  it("keeps the html and lists the attached files", () => {
    const file = { filename: "plan.pdf", mimeType: "application/pdf", size: 1200, data: "JVBE" };
    const thread = createSentThread({ ...draft, html: "<p>Hey</p>", attachments: [file] }, account);
    const [message] = thread.messages;
    expect(message.hasAttachments).toBe(true);
    expect(message.body?.html).toBe("<p>Hey</p>");
    expect(message.body?.attachments).toMatchObject([
      { filename: "plan.pdf", mimeType: "application/pdf", size: 1200 },
    ]);
  });
});

describe("changeBack", () => {
  it("undoes only what changed", () => {
    const before = makeThread({ unread: true });
    const after = { ...before, folder: "archive" as const, unread: false };
    expect(changeBack(after, stateOf(before))).toEqual({ folder: "inbox", unread: true });
  });

  it("is null when nothing changed", () => {
    const thread = makeThread();
    expect(changeBack(thread, stateOf(thread))).toBeNull();
  });
});

describe("categories", () => {
  const categories: Category[] = [
    { id: "updates", label: "CATEGORY_UPDATES", name: "Updates", icon: null },
    { id: "promotions", label: "CATEGORY_PROMOTIONS", name: "Promotions", icon: null },
  ];

  it("finds threads with a message from the sender, whatever the case", () => {
    const thread = makeThread();
    const sender = thread.messages[0].from.email;
    expect(sentBy(thread, sender.toUpperCase())).toBe(true);
    expect(sentBy(thread, "nobody@example.com")).toBe(false);
  });

  it("swaps the category and keeps other labels", () => {
    const thread = makeThread({ labels: ["CATEGORY_UPDATES", "work"] });
    expect(categoryOf(thread, categories)).toBe(categories[0]);
    const filed = withCategory(thread, categories[1], categories);
    expect(filed.labels).toEqual(["work", "CATEGORY_PROMOTIONS"]);
    expect(categoryOf(filed, categories)).toBe(categories[1]);
  });
});
