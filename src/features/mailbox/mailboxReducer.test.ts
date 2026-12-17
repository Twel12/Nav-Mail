import { describe, expect, it } from "vitest";
import { makeMessage, makeThread } from "@/test/fixtures";
import { mailboxReducer } from "./mailboxReducer";

describe("mailboxReducer", () => {
  const thread = makeThread();
  const other = makeThread();
  const state = [thread, other];

  it("patches one thread and leaves the rest untouched", () => {
    const next = mailboxReducer(state, {
      type: "patch",
      id: thread.id,
      change: { folder: "archive", unread: true },
    });
    expect(next[0]).toMatchObject({ folder: "archive", unread: true });
    expect(next[1]).toBe(other);
  });

  it("adds an unknown thread to the top on upsert", () => {
    const added = makeThread();
    expect(mailboxReducer(state, { type: "upsert", thread: added })[0]).toBe(added);
  });

  it("replaces a known thread in place on upsert", () => {
    const updated = { ...thread, subject: "Updated" };
    const next = mailboxReducer(state, { type: "upsert", thread: updated });
    expect(next).toEqual([updated, other]);
  });

  it("keeps loaded bodies when the list is reloaded", () => {
    const message = makeMessage();
    const loaded = makeThread({ messages: [message] });
    const reloaded = { ...loaded, messages: [{ ...message, body: undefined }] };
    const next = mailboxReducer([loaded], { type: "load", threads: [reloaded] });
    expect(next[0].messages[0].body).toEqual(message.body);
  });

  it("drops threads missing from a reload", () => {
    expect(mailboxReducer(state, { type: "load", threads: [other] })).toEqual([other]);
  });
});
