import {
  Archive,
  ArchiveRestore,
  type LucideIcon,
  Mail,
  MailOpen,
  OctagonAlert,
  ShieldCheck,
  Star,
  Trash2,
  Undo2,
} from "lucide-react";
import type { Thread } from "@/types/mail";
import type { Mailbox } from "./mailboxContext";

export interface ThreadAction {
  id: "archive" | "moveToInbox" | "spam" | "trash" | "toggleRead" | "star";
  label: string;
  icon: LucideIcon;
  hotkey?: string;
  removes: boolean;
  active?: boolean;
  run: () => void;
}

type Operations = Pick<
  Mailbox,
  "archive" | "trash" | "reportSpam" | "moveToInbox" | "setUnread" | "toggleStar"
>;

const moveToInboxLabels: Partial<Record<Thread["folder"], [string, LucideIcon]>> = {
  trash: ["Restore", Undo2],
  spam: ["Not spam", ShieldCheck],
};

export function threadActions(thread: Thread, ops: Operations): ThreadAction[] {
  const { id, folder } = thread;
  const actions: ThreadAction[] = [];

  if (folder === "inbox") {
    actions.push({
      id: "archive",
      label: "Archive",
      icon: Archive,
      hotkey: "e",
      removes: true,
      run: () => ops.archive(id),
    });
  } else {
    const [label, icon] = moveToInboxLabels[folder] ?? ["Move to inbox", ArchiveRestore];
    actions.push({
      id: "moveToInbox",
      label,
      icon,
      removes: true,
      run: () => ops.moveToInbox(id),
    });
  }

  if (folder === "inbox" || folder === "archive") {
    actions.push({
      id: "spam",
      label: "Report spam",
      icon: OctagonAlert,
      hotkey: "!",
      removes: true,
      run: () => ops.reportSpam(id),
    });
  }

  if (folder !== "trash") {
    actions.push({
      id: "trash",
      label: "Delete",
      icon: Trash2,
      hotkey: "#",
      removes: true,
      run: () => ops.trash(id),
    });
  }

  actions.push(
    {
      id: "toggleRead",
      label: thread.unread ? "Mark as read" : "Mark as unread",
      icon: thread.unread ? MailOpen : Mail,
      hotkey: "u",
      removes: false,
      run: () => ops.setUnread(id, !thread.unread),
    },
    {
      id: "star",
      label: thread.starred ? "Unstar" : "Star",
      icon: Star,
      hotkey: "s",
      removes: false,
      active: thread.starred,
      run: () => ops.toggleStar(id),
    },
  );

  return actions;
}
