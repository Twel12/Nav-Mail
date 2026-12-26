import { describe, expect, it } from "vitest";
import { makeMessage, makeThread } from "@/test/fixtures";
import type { Thread } from "@/types/mail";
import { KEEP_BODIES, type MailboxState, mailboxReducer } from "./mailboxReducer";
import { needsBodies, withoutBodies } from "./threads";

describe("mailboxReducer", () => {
  const thread = makeThread();
  const other = makeThread();
  const state: MailboxState = { threads: [thread, other], opened: [] };

  const openAll = (threads: Thread[]) =>
    threads.reduce((next, t) => mailboxReducer(next, { type: "upsert", thread: t }), {
      threads: threads.map(withoutBodies),
      opened: [],
    } as MailboxState);

  it("patches one thread and leaves the rest untouched", () => {
    const next = mailboxReducer(state, {
      type: "patch",
      ids: [thread.id],
      change: { folder: "archive", unread: true },
    });
    expect(next.threads[0]).toMatchObject({ folder: "archive", unread: true });
    expect(next.threads[1]).toBe(other);
  });

  it("adds an unknown thread to the top on upsert", () => {
    const added = makeThread();
    expect(mailboxReducer(state, { type: "upsert", thread: added }).threads[0]).toBe(added);
  });

  it("replaces only the changed threads and drops the ones that are gone", () => {
    const third = makeThread();
    const start: MailboxState = { threads: [thread, other, third], opened: [] };
    const arrived = makeThread();
    const renamed = { ...withoutBodies(thread), subject: "Renamed" };
    const next = mailboxReducer(start, {
      type: "replace",
      ids: [thread.id, other.id, arrived.id],
      threads: [renamed, arrived],
    });
    expect(next.threads.map((t) => t.id)).toEqual([arrived.id, thread.id, third.id]);
    expect(next.threads[1]).toEqual({ ...thread, subject: "Renamed" });
    expect(next.threads[2]).toBe(third);
  });

  it("adds found threads and refreshes known ones without dropping bodies", () => {
    const found = makeThread();
    const renamed = { ...withoutBodies(thread), subject: "Renamed" };
    const next = mailboxReducer(state, { type: "merge", threads: [renamed, found] });
    expect(next.threads.map((t) => t.id)).toEqual([thread.id, other.id, found.id]);
    expect(next.threads[0]).toEqual({ ...thread, subject: "Renamed" });
    expect(next.opened).toBe(state.opened);
  });

  it("replaces a known thread in place on upsert", () => {
    const updated = { ...thread, subject: "Updated" };
    const next = mailboxReducer(state, { type: "upsert", thread: updated });
    expect(next.threads).toEqual([updated, other]);
  });

  it("keeps changes made while a thread was loading", () => {
    const read = mailboxReducer(state, {
      type: "patch",
      ids: [thread.id],
      change: { unread: false },
    });
    const loaded = { ...thread, unread: true, subject: "Loaded" };
    const next = mailboxReducer(read, { type: "upsert", thread: loaded });
    expect(next.threads[0]).toMatchObject({ unread: false, subject: "Loaded" });
  });

  it("keeps loaded bodies when the list is reloaded", () => {
    const message = makeMessage();
    const loaded = makeThread({ messages: [message] });
    const opened = mailboxReducer({ threads: [], opened: [] }, { type: "upsert", thread: loaded });
    const next = mailboxReducer(opened, { type: "load", threads: [withoutBodies(loaded)] });
    expect(next.threads[0].messages[0].body).toEqual(message.body);
  });

  it("releases bodies of threads opened longer ago", () => {
    const threads = Array.from({ length: KEEP_BODIES + 1 }, () => makeThread());
    const next = openAll(threads);
    const released = next.threads.find((t) => t.id === threads[0].id)!;
    expect(needsBodies(released)).toBe(true);
    expect(next.threads.filter((t) => !needsBodies(t))).toHaveLength(KEEP_BODIES);

    const reloaded = mailboxReducer(next, { type: "load", threads: threads.map(withoutBodies) });
    expect(reloaded.threads.filter((t) => !needsBodies(t))).toHaveLength(KEEP_BODIES);
  });

  it("keeps a reopened thread's bodies", () => {
    const threads = Array.from({ length: KEEP_BODIES }, () => makeThread());
    const reopened = mailboxReducer(openAll(threads), { type: "upsert", thread: threads[0] });
    const next = mailboxReducer(reopened, { type: "upsert", thread: makeThread() });
    expect(needsBodies(next.threads.find((t) => t.id === threads[0].id)!)).toBe(false);
    expect(needsBodies(next.threads.find((t) => t.id === threads[1].id)!)).toBe(true);
  });

  it("drops threads missing from a reload", () => {
    expect(mailboxReducer(state, { type: "load", threads: [other] }).threads).toEqual([other]);
  });
});
