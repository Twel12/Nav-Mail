import { describe, expect, it, vi } from "vitest";
import { account, makeMessage, makeThread, maya } from "@/test/fixtures";
import type { BlockedSender, Folder } from "@/types/mail";
import {
  blockAction,
  categoryAction,
  muteAction,
  snoozeAction,
  threadActions,
  unsubscribeAction,
} from "./threadActions";

function ops() {
  return {
    archive: vi.fn(),
    trash: vi.fn(),
    reportSpam: vi.fn(),
    moveToInbox: vi.fn(),
    setUnread: vi.fn(),
    setStarred: vi.fn(),
    pickSnooze: vi.fn(),
    unschedule: vi.fn(),
  };
}

const ids = (folder: Folder) => threadActions([makeThread({ folder })], ops()).map((a) => a.id);

describe("threadActions", () => {
  it("offers archive and delete in the inbox", () => {
    expect(ids("inbox")).toEqual(["archive", "snooze", "spam", "trash", "toggleRead", "star"]);
  });

  it("offers move to inbox outside the inbox", () => {
    expect(ids("archive")).toEqual([
      "moveToInbox",
      "snooze",
      "spam",
      "trash",
      "toggleRead",
      "star",
    ]);
  });

  it("offers not spam and delete in spam", () => {
    const [notSpam, ...rest] = threadActions([makeThread({ folder: "spam" })], ops());
    expect(notSpam).toMatchObject({ id: "moveToInbox", label: "Not spam" });
    expect(rest.map((a) => a.id)).toEqual(["trash", "toggleRead", "star"]);
  });

  it("does not offer report spam for your own mail", () => {
    expect(ids("sent")).not.toContain("spam");
  });

  it("offers restore but not delete in the trash", () => {
    const [restore, ...rest] = threadActions([makeThread({ folder: "trash" })], ops());
    expect(restore.label).toBe("Restore");
    expect(rest.map((a) => a.id)).toEqual(["toggleRead", "star"]);
  });

  it("marks only folder changes as removing the thread", () => {
    const removing = threadActions([makeThread()], ops()).filter((a) => a.removes);
    expect(removing.map((a) => a.id)).toEqual(["archive", "spam", "trash"]);
  });

  it("runs the matching mailbox operation", () => {
    const thread = makeThread({ unread: true });
    const mailbox = ops();
    for (const action of threadActions([thread], mailbox)) action.run();
    expect(mailbox.archive).toHaveBeenCalledWith(thread.id);
    expect(mailbox.trash).toHaveBeenCalledWith(thread.id);
    expect(mailbox.reportSpam).toHaveBeenCalledWith(thread.id);
    expect(mailbox.setUnread).toHaveBeenCalledWith(thread.id, false);
    expect(mailbox.setStarred).toHaveBeenCalledWith(thread.id, true);
  });
});

describe("threadActions on a selection", () => {
  it("offers only what applies to every thread", () => {
    const inbox = makeThread();
    const trashed = makeThread({ folder: "trash" });
    const ids = threadActions([inbox, trashed], ops()).map((a) => a.id);
    expect(ids).toEqual(["toggleRead", "star"]);
  });

  it("uses a generic move label for mixed folders", () => {
    const actions = threadActions(
      [makeThread({ folder: "spam" }), makeThread({ folder: "trash" })],
      ops(),
    );
    expect(actions[0]).toMatchObject({ id: "moveToInbox", label: "Move to inbox" });
  });

  it("marks all as read when any is unread, and stars unless all are starred", () => {
    const [a, b] = [makeThread({ unread: true }), makeThread({ starred: true })];
    const mailbox = ops();
    const actions = threadActions([a, b], mailbox);
    const read = actions.find((x) => x.id === "toggleRead")!;
    const star = actions.find((x) => x.id === "star")!;
    expect(read.label).toBe("Mark as read");
    expect(star).toMatchObject({ label: "Star", active: false });
    read.run();
    star.run();
    expect(mailbox.setUnread.mock.calls).toEqual([
      [a.id, false],
      [b.id, false],
    ]);
    expect(mailbox.setStarred.mock.calls).toEqual([
      [a.id, true],
      [b.id, true],
    ]);
  });

  it("describes what can be undone", () => {
    const [archive, snooze, spam, trash, read] = threadActions([makeThread()], ops());
    expect(archive.done!(1)).toBe("Archived 1 conversation");
    expect(snooze.done).toBeUndefined();
    expect(spam.done!(3)).toBe("Reported 3 conversations as spam");
    expect(trash.done!(2)).toBe("Deleted 2 conversations");
    expect(read.done).toBeUndefined();
  });

  it("asks when to snooze, then snoozes every selected thread", () => {
    const threads = [makeThread(), makeThread()];
    const mailbox = ops();
    const ask = threadActions(threads, mailbox).find((action) => action.id === "snooze")!;
    ask.run();
    expect(mailbox.pickSnooze).toHaveBeenCalledWith(threads);
    expect(ask.removes).toBe(false);

    const snooze = vi.fn();
    const until = new Date(2026, 11, 19, 8).getTime();
    const snoozed = snoozeAction(threads, until, snooze);
    snoozed.run();
    expect(snooze.mock.calls).toEqual(threads.map((thread) => [thread.id, until]));
    expect(snoozed.removes).toBe(true);
    expect(snoozed.done!(2)).toMatch(/^Snoozed 2 conversations until /);
  });

  it("only offers to cancel a scheduled message", () => {
    const threads = [makeThread({ folder: "scheduled" }), makeThread({ folder: "scheduled" })];
    const mailbox = ops();
    const actions = threadActions(threads, mailbox);
    expect(actions.map((action) => action.id)).toEqual(["unschedule"]);
    actions[0].run();
    expect(mailbox.unschedule.mock.calls).toEqual(threads.map((thread) => [thread.id]));
    expect(threadActions([threads[0], makeThread()], mailbox)).toEqual([]);
  });

  it("does not snooze sent mail, drafts, spam or trash", () => {
    for (const folder of ["sent", "drafts", "spam", "trash"] as const) {
      expect(ids(folder)).not.toContain("snooze");
    }
  });

  it("archives every selected thread", () => {
    const threads = [makeThread(), makeThread()];
    const mailbox = ops();
    threadActions(threads, mailbox)[0].run();
    expect(mailbox.archive.mock.calls).toEqual(threads.map((t) => [t.id]));
  });
});

describe("blockAction", () => {
  const blocking = (blocked: BlockedSender[] = []) => ({
    accounts: [account],
    blocked,
    block: vi.fn(),
    unblock: vi.fn(),
  });

  it("blocks the sender and moves the thread to spam", () => {
    const thread = makeThread();
    const ops = blocking();
    const action = blockAction(thread, ops)!;
    expect(action).toMatchObject({ id: "block", label: "Block Maya Chen", removes: true });
    action.run();
    expect(ops.block).toHaveBeenCalledWith(thread.id, maya.email);
    expect(action.done!(1)).toBe("Blocked Maya Chen");
    action.undo!();
    expect(ops.unblock).toHaveBeenCalledWith(account.id, maya.email);
  });

  it("keeps the thread in place when it is not in the inbox or archive", () => {
    expect(blockAction(makeThread({ folder: "spam" }), blocking())!.removes).toBe(false);
  });

  it("unblocks a blocked sender", () => {
    const ops = blocking([{ account: account.id, email: "maya@example.com" }]);
    const action = blockAction(makeThread(), ops)!;
    expect(action).toMatchObject({ id: "unblock", label: "Unblock Maya Chen", removes: false });
    action.run();
    expect(ops.unblock).toHaveBeenCalledWith(account.id, maya.email);
  });

  it("only counts a block made in the thread's own account", () => {
    const ops = blocking([{ account: "other", email: "maya@example.com" }]);
    expect(blockAction(makeThread(), ops)!.id).toBe("block");
  });

  it("has nothing to block in your own threads", () => {
    const thread = makeThread({ messages: [makeMessage({ from: account, to: [maya] })] });
    expect(blockAction(thread, blocking())).toBeUndefined();
  });

  it("blocks senders in IMAP accounts too", () => {
    const servers = {
      imapHost: "imap.example.com",
      imapPort: 993,
      smtpHost: "smtp.example.com",
      smtpPort: 587,
      username: account.email,
    };
    const ops = {
      ...blocking(),
      accounts: [{ ...account, kind: { type: "imap" as const, ...servers } }],
    };
    expect(blockAction(makeThread(), ops)!.id).toBe("block");
  });
});

describe("categoryAction", () => {
  it("offers to move the sender and opens the picker", () => {
    const thread = makeThread();
    const pick = vi.fn();
    const action = categoryAction(thread, [account], pick)!;
    expect(action).toMatchObject({ id: "categorize", label: "Move Maya Chen to…", removes: false });
    action.run();
    expect(pick).toHaveBeenCalledWith(thread);
  });

  it("has nothing to move in your own threads or scheduled mail", () => {
    const mine = makeThread({ messages: [makeMessage({ from: account, to: [maya] })] });
    expect(categoryAction(mine, [account], vi.fn())).toBeUndefined();
    expect(categoryAction(makeThread({ folder: "scheduled" }), [account], vi.fn())).toBeUndefined();
  });
});

describe("unsubscribeAction", () => {
  const unsubscribe = { url: "https://news.example.com/u/1", oneClick: true };

  it("offers to unsubscribe when a message carries a link", () => {
    const thread = makeThread({ messages: [makeMessage({ unsubscribe })] });
    const run = vi.fn();
    const action = unsubscribeAction(thread, run)!;
    expect(action).toMatchObject({ id: "unsubscribe", removes: false });
    expect(action.done!(1)).toBe("Unsubscribing from Maya Chen");
    action.run();
    expect(run).toHaveBeenCalledWith(thread.id);
  });

  it("stays away from mail without a link", () => {
    expect(unsubscribeAction(makeThread(), vi.fn())).toBeUndefined();
  });
});

describe("muteAction", () => {
  it("mutes inbox mail out of the inbox and can undo it", () => {
    const thread = makeThread();
    const mute = vi.fn();
    const action = muteAction([thread], mute)!;
    expect(action).toMatchObject({ id: "mute", hotkey: "m", removes: true });
    action.run();
    action.undo!();
    expect(mute.mock.calls).toEqual([
      [thread.id, true],
      [thread.id, false],
    ]);
  });

  it("offers unmute when every thread is muted", () => {
    const thread = makeThread({ folder: "archive", muted: true });
    const mute = vi.fn();
    const action = muteAction([thread], mute)!;
    expect(action).toMatchObject({ id: "unmute", removes: false });
    action.run();
    expect(mute).toHaveBeenCalledWith(thread.id, false);
  });

  it("is not offered outside the inbox and archive", () => {
    expect(muteAction([makeThread({ folder: "trash" })], vi.fn())).toBeUndefined();
  });
});
