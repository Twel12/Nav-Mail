import { describe, expect, it, vi } from "vitest";
import { makeThread } from "@/test/fixtures";
import type { Folder } from "@/types/mail";
import { threadActions } from "./threadActions";

function ops() {
  return {
    archive: vi.fn(),
    trash: vi.fn(),
    moveToInbox: vi.fn(),
    setUnread: vi.fn(),
    toggleStar: vi.fn(),
  };
}

const ids = (folder: Folder) => threadActions(makeThread({ folder }), ops()).map((a) => a.id);

describe("threadActions", () => {
  it("offers archive and delete in the inbox", () => {
    expect(ids("inbox")).toEqual(["archive", "trash", "toggleRead", "star"]);
  });

  it("offers move to inbox outside the inbox", () => {
    expect(ids("archive")).toEqual(["moveToInbox", "trash", "toggleRead", "star"]);
  });

  it("offers restore but not delete in the trash", () => {
    const [restore, ...rest] = threadActions(makeThread({ folder: "trash" }), ops());
    expect(restore.label).toBe("Restore");
    expect(rest.map((a) => a.id)).toEqual(["toggleRead", "star"]);
  });

  it("marks only folder changes as removing the thread", () => {
    const removing = threadActions(makeThread(), ops()).filter((a) => a.removes);
    expect(removing.map((a) => a.id)).toEqual(["archive", "trash"]);
  });

  it("runs the matching mailbox operation", () => {
    const thread = makeThread({ unread: true });
    const mailbox = ops();
    for (const action of threadActions(thread, mailbox)) action.run();
    expect(mailbox.archive).toHaveBeenCalledWith(thread.id);
    expect(mailbox.trash).toHaveBeenCalledWith(thread.id);
    expect(mailbox.setUnread).toHaveBeenCalledWith(thread.id, false);
    expect(mailbox.toggleStar).toHaveBeenCalledWith(thread.id);
  });
});
