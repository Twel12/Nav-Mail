import { describe, expect, it } from "vitest";
import { makeMessage, makeThread } from "@/test/fixtures";
import { mailboxReducer } from "./mailboxReducer";

describe("mailboxReducer", () => {
  const thread = makeThread();
  const other = makeThread();
  const state = [thread, other];

  it("moves a thread to another folder", () => {
    const next = mailboxReducer(state, { type: "move", id: thread.id, folder: "archive" });
    expect(next[0].folder).toBe("archive");
    expect(next[1]).toBe(other);
  });

  it("sets the unread flag", () => {
    const next = mailboxReducer(state, { type: "setUnread", id: thread.id, unread: true });
    expect(next[0].unread).toBe(true);
  });

  it("toggles the star", () => {
    const once = mailboxReducer(state, { type: "toggleStar", id: thread.id });
    const twice = mailboxReducer(once, { type: "toggleStar", id: thread.id });
    expect(once[0].starred).toBe(true);
    expect(twice[0].starred).toBe(false);
  });

  it("adds new threads to the top", () => {
    const added = makeThread();
    expect(mailboxReducer(state, { type: "add", thread: added })[0]).toBe(added);
  });

  it("appends a message to a thread", () => {
    const message = makeMessage();
    const next = mailboxReducer(state, { type: "append", id: thread.id, message });
    expect(next[0].messages.at(-1)).toBe(message);
    expect(state[0].messages).toHaveLength(1);
  });
});
