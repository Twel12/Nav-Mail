import { describe, expect, it, vi } from "vitest";
import { account, makeMessage, makeThread, maya } from "@/test/fixtures";
import type { Folder } from "@/types/mail";
import { blockAction, threadActions } from "./threadActions";

function ops() {
  return {
    archive: vi.fn(),
    trash: vi.fn(),
    reportSpam: vi.fn(),
    moveToInbox: vi.fn(),
    setUnread: vi.fn(),
    toggleStar: vi.fn(),
  };
}

const ids = (folder: Folder) => threadActions(makeThread({ folder }), ops()).map((a) => a.id);

describe("threadActions", () => {
  it("offers archive and delete in the inbox", () => {
    expect(ids("inbox")).toEqual(["archive", "spam", "trash", "toggleRead", "star"]);
  });

  it("offers move to inbox outside the inbox", () => {
    expect(ids("archive")).toEqual(["moveToInbox", "spam", "trash", "toggleRead", "star"]);
  });

  it("offers not spam and delete in spam", () => {
    const [notSpam, ...rest] = threadActions(makeThread({ folder: "spam" }), ops());
    expect(notSpam).toMatchObject({ id: "moveToInbox", label: "Not spam" });
    expect(rest.map((a) => a.id)).toEqual(["trash", "toggleRead", "star"]);
  });

  it("does not offer report spam for your own mail", () => {
    expect(ids("sent")).not.toContain("spam");
  });

  it("offers restore but not delete in the trash", () => {
    const [restore, ...rest] = threadActions(makeThread({ folder: "trash" }), ops());
    expect(restore.label).toBe("Restore");
    expect(rest.map((a) => a.id)).toEqual(["toggleRead", "star"]);
  });

  it("marks only folder changes as removing the thread", () => {
    const removing = threadActions(makeThread(), ops()).filter((a) => a.removes);
    expect(removing.map((a) => a.id)).toEqual(["archive", "spam", "trash"]);
  });

  it("runs the matching mailbox operation", () => {
    const thread = makeThread({ unread: true });
    const mailbox = ops();
    for (const action of threadActions(thread, mailbox)) action.run();
    expect(mailbox.archive).toHaveBeenCalledWith(thread.id);
    expect(mailbox.trash).toHaveBeenCalledWith(thread.id);
    expect(mailbox.reportSpam).toHaveBeenCalledWith(thread.id);
    expect(mailbox.setUnread).toHaveBeenCalledWith(thread.id, false);
    expect(mailbox.toggleStar).toHaveBeenCalledWith(thread.id);
  });
});

describe("blockAction", () => {
  const blocking = (blocked: string[] = []) => ({
    account,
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
  });

  it("keeps the thread in place when it is not in the inbox or archive", () => {
    expect(blockAction(makeThread({ folder: "spam" }), blocking())!.removes).toBe(false);
  });

  it("unblocks a blocked sender", () => {
    const ops = blocking(["maya@example.com"]);
    const action = blockAction(makeThread(), ops)!;
    expect(action).toMatchObject({ id: "unblock", label: "Unblock Maya Chen", removes: false });
    action.run();
    expect(ops.unblock).toHaveBeenCalledWith(maya.email);
  });

  it("has nothing to block in your own threads", () => {
    const thread = makeThread({ messages: [makeMessage({ from: account, to: [maya] })] });
    expect(blockAction(thread, blocking())).toBeUndefined();
  });
});
