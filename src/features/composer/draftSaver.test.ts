import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Draft } from "@/types/mail";
import { AUTOSAVE_DELAY, createDraftSaver } from "./draftSaver";

function draft(body: string): Draft {
  return { to: "maya@example.com", cc: "", bcc: "", subject: "", body, html: "", attachments: [] };
}

function fakeStore() {
  let next = 0;
  return {
    save: vi.fn(async (_draft: Draft, id?: string) => id ?? `r${++next}`),
    remove: vi.fn<(id: string) => Promise<void>>(async () => {}),
    changed: vi.fn(),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createDraftSaver", () => {
  it("saves once typing pauses and keeps the draft id", async () => {
    const store = fakeStore();
    const saver = createDraftSaver(store, undefined, null);
    saver.update(draft("H"));
    saver.update(draft("Hi"));
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    expect(store.save).toHaveBeenCalledTimes(1);
    expect(store.save).toHaveBeenLastCalledWith(draft("Hi"), undefined);
    saver.update(draft("Hi!"));
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    expect(store.save).toHaveBeenLastCalledWith(draft("Hi!"), "r1");
  });

  it("does not save a reopened draft that was not changed", async () => {
    const store = fakeStore();
    const content = draft("Hi");
    const saver = createDraftSaver(store, "r9", content);
    saver.update(content);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    saver.close();
    await vi.runAllTimersAsync();
    expect(store.save).not.toHaveBeenCalled();
    expect(store.changed).not.toHaveBeenCalled();
  });

  it("saves right away on close and refreshes the mailbox", async () => {
    const store = fakeStore();
    const saver = createDraftSaver(store, undefined, null);
    saver.update(draft("Hi"));
    saver.close();
    await vi.runAllTimersAsync();
    expect(store.save).toHaveBeenCalledTimes(1);
    expect(store.changed).toHaveBeenCalled();
  });

  it("refreshes the mailbox on close after an earlier autosave", async () => {
    const store = fakeStore();
    const saver = createDraftSaver(store, undefined, null);
    saver.update(draft("Hi"));
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    saver.close();
    await vi.runAllTimersAsync();
    expect(store.save).toHaveBeenCalledTimes(1);
    expect(store.changed).toHaveBeenCalledTimes(1);
  });

  it("deletes the draft when it is emptied", async () => {
    const store = fakeStore();
    const saver = createDraftSaver(store, "r9", draft("Hi"));
    saver.update(null);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    expect(store.remove).toHaveBeenCalledWith("r9");
  });

  it("hands over the id of a save still in flight when sending", async () => {
    const store = fakeStore();
    const saver = createDraftSaver(store, undefined, null);
    saver.update(draft("Hi"));
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    saver.update(draft("Hi!"));
    expect(await saver.take()).toBe("r1");
    saver.close();
    await vi.runAllTimersAsync();
    expect(store.save).toHaveBeenCalledTimes(1);
  });

  it("deletes a saved draft on discard", async () => {
    const store = fakeStore();
    const saver = createDraftSaver(store, undefined, null);
    saver.update(draft("Hi"));
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    await saver.discard();
    expect(store.remove).toHaveBeenCalledWith("r1");
    expect(store.changed).toHaveBeenCalled();
  });

  it("discards an unsaved draft without touching Gmail", async () => {
    const store = fakeStore();
    const saver = createDraftSaver(store, undefined, null);
    saver.update(draft("Hi"));
    await saver.discard();
    await vi.runAllTimersAsync();
    expect(store.save).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
  });
});
