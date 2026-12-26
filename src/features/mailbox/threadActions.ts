import {
  AlarmClock,
  Archive,
  Bell,
  BellOff,
  CalendarX2,
  ArchiveRestore,
  FolderInput,
  MailX,
  type LucideIcon,
  Mail,
  MailOpen,
  OctagonAlert,
  ShieldCheck,
  Star,
  Trash2,
  Undo2,
  UserCheck,
  UserX,
} from "lucide-react";
import { formatLaterTime } from "@/lib/format";
import type { Account, Thread } from "@/types/mail";
import type { Mailbox, ThreadOperations } from "./mailboxContext";
import { accountOf, canReportSpam, correspondent } from "./selectors";

export interface ThreadAction {
  id:
    | "archive"
    | "moveToInbox"
    | "snooze"
    | "unschedule"
    | "spam"
    | "trash"
    | "toggleRead"
    | "star"
    | "block"
    | "unblock"
    | "categorize"
    | "unsubscribe"
    | "mute"
    | "dropReminder"
    | "unmute";
  label: string;
  icon: LucideIcon;
  hotkey?: string;
  removes: boolean;
  active?: boolean;
  run: () => void;
  done?: (count: number) => string;
  undo?: () => void;
}

const conversations = (count: number) =>
  `${count} ${count === 1 ? "conversation" : "conversations"}`;

type Operations = ThreadOperations & { pickSnooze: (threads: Thread[]) => void };

const moveToInboxLabels: Partial<Record<Thread["folder"], [string, LucideIcon]>> = {
  trash: ["Restore", Undo2],
  spam: ["Not spam", ShieldCheck],
};

export function threadActions(threads: Thread[], ops: Operations): ThreadAction[] {
  const every = (test: (thread: Thread) => boolean) => threads.every(test);
  const together = (run: (ids: string[]) => void) => () => run(threads.map((thread) => thread.id));
  const folders = new Set(threads.map((thread) => thread.folder));
  const actions: ThreadAction[] = [];

  if (folders.has("scheduled")) {
    if (folders.size > 1) return [];
    return [
      {
        id: "unschedule",
        label: "Cancel send",
        icon: CalendarX2,
        removes: true,
        run: () => threads.forEach((thread) => ops.unschedule(thread.id)),
      },
    ];
  }

  if (every((thread) => thread.folder === "inbox")) {
    actions.push({
      id: "archive",
      label: "Archive",
      icon: Archive,
      hotkey: "e",
      removes: true,
      run: together(ops.archive),
      done: (n) => `Archived ${conversations(n)}`,
    });
  } else if (every((thread) => thread.folder !== "inbox")) {
    const [folder] = folders;
    const [label, icon] = (folders.size === 1 && moveToInboxLabels[folder]) || [
      "Move to inbox",
      ArchiveRestore,
    ];
    actions.push({
      id: "moveToInbox",
      label,
      icon,
      removes: true,
      run: together(ops.moveToInbox),
      done: (n) => `Moved ${conversations(n)} to the inbox`,
    });
  }

  if (every((thread) => thread.folder === "inbox" || thread.folder === "archive")) {
    actions.push({
      id: "snooze",
      label: "Snooze",
      icon: AlarmClock,
      hotkey: "h",
      removes: false,
      run: () => ops.pickSnooze(threads),
    });
  }

  if (every(canReportSpam)) {
    actions.push({
      id: "spam",
      label: "Report spam",
      icon: OctagonAlert,
      hotkey: "!",
      removes: true,
      run: together(ops.reportSpam),
      done: (n) => `Reported ${conversations(n)} as spam`,
    });
  }

  if (every((thread) => thread.folder !== "trash")) {
    actions.push({
      id: "trash",
      label: "Delete",
      icon: Trash2,
      hotkey: "#",
      removes: true,
      run: together(ops.trash),
      done: (n) => `Deleted ${conversations(n)}`,
    });
  }

  const unread = threads.some((thread) => thread.unread);
  const starred = every((thread) => thread.starred);
  actions.push(
    {
      id: "toggleRead",
      label: unread ? "Mark as read" : "Mark as unread",
      icon: unread ? MailOpen : Mail,
      hotkey: "u",
      removes: false,
      run: together((ids) => ops.setUnread(ids, !unread)),
    },
    {
      id: "star",
      label: starred ? "Unstar" : "Star",
      icon: Star,
      hotkey: "s",
      removes: false,
      active: starred,
      run: together((ids) => ops.setStarred(ids, !starred)),
    },
  );

  return actions;
}

export function snoozeAction(
  threads: Thread[],
  until: number,
  snooze: Mailbox["snooze"],
): ThreadAction {
  return {
    id: "snooze",
    label: "Snooze",
    icon: AlarmClock,
    removes: true,
    run: () => threads.forEach((thread) => snooze(thread.id, until)),
    done: (n) => `Snoozed ${conversations(n)} until ${formatLaterTime(until)}`,
  };
}

export function muteAction(threads: Thread[], mute: Mailbox["mute"]): ThreadAction | undefined {
  if (!threads.every((t) => t.folder === "inbox" || t.folder === "archive")) return undefined;
  const each = (flag: boolean) => () => threads.forEach((thread) => mute(thread.id, flag));
  if (threads.every((thread) => thread.muted)) {
    return {
      id: "unmute",
      label: "Unmute",
      icon: Bell,
      hotkey: "m",
      removes: false,
      run: each(false),
    };
  }
  return {
    id: "mute",
    label: "Mute",
    icon: BellOff,
    hotkey: "m",
    removes: threads.some((thread) => thread.folder === "inbox"),
    run: each(true),
    done: (n) => `Muted ${conversations(n)}`,
    undo: each(false),
  };
}

export function reminderAction(
  thread: Thread,
  dropReminder: (id: string) => void,
): ThreadAction | undefined {
  if (!thread.reminder) return undefined;
  const { at, due } = thread.reminder;
  return {
    id: "dropReminder",
    label: due ? "Dismiss reminder" : `Cancel reminder (${formatLaterTime(at)})`,
    icon: BellOff,
    removes: due,
    run: () => dropReminder(thread.id),
    done: () => (due ? "Reminder dismissed" : "Reminder cancelled"),
  };
}

export function unsubscribeAction(
  thread: Thread,
  unsubscribe: (id: string) => void,
): ThreadAction | undefined {
  if (thread.folder === "scheduled") return undefined;
  const offer = [...thread.messages].reverse().find((message) => message.unsubscribe);
  if (!offer) return undefined;
  const name = offer.from.name || offer.from.email;
  return {
    id: "unsubscribe",
    label: "Unsubscribe",
    icon: MailX,
    removes: false,
    run: () => unsubscribe(thread.id),
    done: () => `Unsubscribing from ${name}`,
  };
}

export function categoryAction(
  thread: Thread,
  accounts: Account[],
  pickCategory: (thread: Thread) => void,
): ThreadAction | undefined {
  if (thread.folder === "scheduled") return undefined;
  const sender = correspondent(thread, accountOf(accounts, thread).email);
  if (!sender) return undefined;
  return {
    id: "categorize",
    label: `Move ${sender.name || sender.email} to…`,
    icon: FolderInput,
    removes: false,
    run: () => pickCategory(thread),
  };
}

export function blockAction(
  thread: Thread,
  {
    accounts,
    blocked,
    block,
    unblock,
  }: Pick<Mailbox, "accounts" | "blocked" | "block" | "unblock">,
): ThreadAction | undefined {
  const account = accountOf(accounts, thread);
  if (thread.folder === "scheduled") return undefined;
  const sender = correspondent(thread, account.email);
  if (!sender) return undefined;
  const name = sender.name || sender.email;
  const email = sender.email.toLowerCase();
  if (blocked.some((b) => b.account === thread.account && b.email === email)) {
    return {
      id: "unblock",
      label: `Unblock ${name}`,
      icon: UserCheck,
      removes: false,
      run: () => unblock(thread.account, sender.email),
    };
  }
  return {
    id: "block",
    label: `Block ${name}`,
    icon: UserX,
    removes: canReportSpam(thread),
    run: () => block(thread.id, sender.email),
    done: () => `Blocked ${name}`,
    undo: () => unblock(thread.account, sender.email),
  };
}
