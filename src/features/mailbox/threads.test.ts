import { describe, expect, it } from "vitest";
import { account, makeMessage, makeThread } from "@/test/fixtures";
import { createSentThread, needsBodies } from "./threads";

const draft = { to: "sam@example.com", cc: "", bcc: "", subject: "Hi", body: "Hey\n\nthere" };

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
