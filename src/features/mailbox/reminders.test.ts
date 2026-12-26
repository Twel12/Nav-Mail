import { describe, expect, it } from "vitest";
import { makeMessage, makeThread } from "@/test/fixtures";
import { endsReminder, remindAfterSending, withReminder } from "./reminders";
import { listDate, threadsInView } from "./selectors";
import { restoreState } from "./threads";

const reminder = (due: boolean) => ({ threadId: "t", at: 500, lastReceived: 0, due });

describe("reminders", () => {
  it("brings a thread to the inbox once it is due", () => {
    const sent = makeThread({ folder: "archive" });
    expect(withReminder(sent, reminder(false)).folder).toBe("archive");
    expect(withReminder(sent, reminder(true)).folder).toBe("inbox");
    expect(withReminder(sent, undefined)).toBe(sent);
  });

  it("sorts a due thread by when it came due", () => {
    const message = (date: number) => [makeMessage({ date })];
    const old = withReminder(makeThread({ messages: message(100) }), reminder(true));
    const recent = makeThread({ messages: message(300) });
    const inbox = { id: "inbox", name: "", icon: null, matches: () => true };
    expect(threadsInView([recent, old], inbox)).toEqual([old, recent]);
    expect(listDate(old)).toBe(500);
    expect(listDate({ ...old, reminder: reminder(false) })).toBe(100);
  });

  it("ends when a due thread is filed, or any thread is thrown away", () => {
    expect(endsReminder(reminder(false), "archive")).toBe(false);
    expect(endsReminder(reminder(true), "archive")).toBe(true);
    expect(endsReminder(reminder(false), "trash")).toBe(true);
  });

  it("moves a reminder that would come before a scheduled send", () => {
    expect(remindAfterSending({ remindAt: 300 }, 1000, 100)).toEqual({ remindAt: 1200 });
    expect(remindAfterSending({ remindAt: 2000 }, 1000, 100)).toEqual({ remindAt: 2000 });
    expect(remindAfterSending({}, 1000, 100)).toEqual({});
  });

  it("puts a due reminder back instead of moving the thread", () => {
    const due = withReminder(makeThread({ folder: "archive" }), reminder(true));
    const filed = { ...due, folder: "archive" as const, unread: true, reminder: undefined };
    expect(restoreState(filed, due)).toEqual({
      change: { unread: false },
      reminder: reminder(true),
    });
    expect(restoreState(due, due)).toEqual({ change: null, reminder: undefined });
  });
});
