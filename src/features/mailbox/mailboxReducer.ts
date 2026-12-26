import type { Thread, ThreadChange } from "@/types/mail";
import { applyChange, mergeBodies, withoutBodies } from "./threads";

export const KEEP_BODIES = 5;

export interface MailboxState {
  threads: Thread[];
  opened: string[];
}

export type MailboxAction =
  | { type: "load"; threads: Thread[] }
  | { type: "upsert"; thread: Thread }
  | { type: "merge"; threads: Thread[] }
  | { type: "replace"; ids: string[]; threads: Thread[] }
  | { type: "patch"; ids: string[]; change: ThreadChange };

export function mailboxReducer(state: MailboxState, action: MailboxAction): MailboxState {
  const { threads, opened } = state;
  switch (action.type) {
    case "load": {
      const kept = new Map(
        threads.filter((thread) => opened.includes(thread.id)).map((thread) => [thread.id, thread]),
      );
      return {
        threads: action.threads.map((thread) => mergeBodies(kept.get(thread.id), thread)),
        opened,
      };
    }
    case "upsert": {
      const { thread } = action;
      const recent = [thread.id, ...opened.filter((id) => id !== thread.id)];
      const evicted = new Set(recent.slice(KEEP_BODIES));
      const updated = threads.map((t) =>
        t.id === thread.id
          ? { ...thread, folder: t.folder, unread: t.unread, starred: t.starred }
          : evicted.has(t.id)
            ? withoutBodies(t)
            : t,
      );
      const exists = threads.some((t) => t.id === thread.id);
      return {
        threads: exists ? updated : [thread, ...updated],
        opened: recent.slice(0, KEEP_BODIES),
      };
    }
    case "merge": {
      const incoming = new Map(action.threads.map((thread) => [thread.id, thread]));
      const known = new Set(threads.map((thread) => thread.id));
      return {
        threads: [
          ...threads.map((thread) => mergeBodies(thread, incoming.get(thread.id) ?? thread)),
          ...action.threads.filter((thread) => !known.has(thread.id)),
        ],
        opened,
      };
    }
    case "replace": {
      const incoming = new Map(action.threads.map((thread) => [thread.id, thread]));
      const changed = new Set(action.ids);
      const known = new Set(threads.map((thread) => thread.id));
      return {
        threads: [
          ...action.threads.filter((thread) => !known.has(thread.id)),
          ...threads.flatMap((thread) => {
            if (!changed.has(thread.id)) return [thread];
            const next = incoming.get(thread.id);
            return next ? [mergeBodies(thread, next)] : [];
          }),
        ],
        opened,
      };
    }
    case "patch": {
      const changed = new Set(action.ids);
      return {
        threads: threads.map((thread) =>
          changed.has(thread.id) ? applyChange(thread, action.change) : thread,
        ),
        opened,
      };
    }
  }
}
