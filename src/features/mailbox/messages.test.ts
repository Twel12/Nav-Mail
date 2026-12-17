import { describe, expect, it } from "vitest";
import { account, makeMessage, makeThread, maya } from "@/test/fixtures";
import { createSentThread, replyRecipient } from "./messages";

describe("createSentThread", () => {
  it("files the draft under sent", () => {
    const thread = createSentThread({ to: "sam@example.com", subject: "Hi", body: "Hey" }, account);
    expect(thread.folder).toBe("sent");
    expect(thread.messages[0]).toMatchObject({ from: account, body: "Hey" });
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

  it("replies to the original recipient on a sent thread", () => {
    const thread = makeThread({ messages: [makeMessage({ from: account, to: [maya] })] });
    expect(replyRecipient(thread, account)).toBe(maya);
  });
});
