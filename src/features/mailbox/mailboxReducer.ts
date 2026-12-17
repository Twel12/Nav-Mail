import type { Thread, ThreadChange } from "@/types/mail";
import { applyChange, mergeBodies } from "./threads";

export type MailboxAction =
  | { type: "load"; threads: Thread[] }
  | { type: "upsert"; thread: Thread }
  | { type: "patch"; id: string; change: ThreadChange };

export function mailboxReducer(threads: Thread[], action: MailboxAction): Thread[] {
  switch (action.type) {
    case "load": {
      const previous = new Map(threads.map((thread) => [thread.id, thread]));
      return action.threads.map((thread) => mergeBodies(previous.get(thread.id), thread));
    }
    case "upsert": {
      const exists = threads.some((thread) => thread.id === action.thread.id);
      return exists
        ? threads.map((thread) => (thread.id === action.thread.id ? action.thread : thread))
        : [action.thread, ...threads];
    }
    case "patch":
      return threads.map((thread) =>
        thread.id === action.id ? applyChange(thread, action.change) : thread,
      );
  }
}
