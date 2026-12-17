import { describe, expect, it } from "vitest";
import { account, makeMessage, makeThread, maya } from "@/test/fixtures";
import { createSentThread, needsBodies, replyRecipient } from "./threads";

describe("createSentThread", () => {
  it("files the draft under sent with a snippet and body", () => {
    const thread = createSentThread(
      { to: "sam@example.com", subject: "Hi", body: "Hey\n\nthere" },
      account,
    );
    expect(thread.folder).toBe("sent");
    expect(thread.messages[0]).toMatchObject({
      from: account,
      snippet: "Hey there",
      body: { text: "Hey\n\nthere", html: null },
    });
  });

  it("uses a placeholder for an empty subject", () => {
    const thread = createSentThread({ to: "sam@example.com", subject: "", body: "" }, account);
    expect(thread.subject).toBe("(no subject)");
  });
});

describe("replyRecipient", () => {
  it("replies to the first person who is not the account", () => {
    const thread = makeThread({
      messages: [makeMessage({ from: account, to: [maya] }), makeMessage({ from: maya })],
    });
    expect(replyRecipient(thread, account)).toBe(maya);
  });

  it("replies to the original recipient on a thread you started", () => {
    const thread = makeThread({ messages: [makeMessage({ from: account, to: [maya] })] });
    expect(replyRecipient(thread, account)).toBe(maya);
  });
});

describe("needsBodies", () => {
  it("is true when any message has not been loaded", () => {
    expect(needsBodies(makeThread())).toBe(false);
    expect(needsBodies(makeThread({ messages: [makeMessage({ body: undefined })] }))).toBe(true);
  });
});
