import { describe, expect, it } from "vitest";
import { account } from "@/test/fixtures";
import { scheduledThread } from "./scheduled";

describe("scheduledThread", () => {
  it("lists a scheduled message like a one-message thread", () => {
    const thread = scheduledThread(
      {
        id: "acct:s1",
        account: account.id,
        threadId: "acct:t1",
        sendAt: 1_700_000_000_000,
        draft: {
          to: "Maya Chen <maya@example.com>",
          cc: "",
          bcc: "",
          subject: "Plans",
          body: "See you\nat noon",
          html: "",
          attachments: [],
        },
      },
      account,
    );
    expect(thread).toMatchObject({
      id: "acct:s1",
      subject: "Plans",
      folder: "scheduled",
      scheduledAt: 1_700_000_000_000,
      unread: false,
    });
    expect(thread.messages[0]).toMatchObject({
      from: account,
      to: [{ name: "Maya Chen", email: "maya@example.com" }],
      snippet: "See you at noon",
      date: 1_700_000_000_000,
      draft: true,
    });
  });
});
