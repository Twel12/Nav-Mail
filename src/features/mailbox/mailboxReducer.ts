import type { Folder, Message, Thread } from "@/types/mail";

export type MailboxAction =
  | { type: "move"; id: string; folder: Folder }
  | { type: "setUnread"; id: string; unread: boolean }
  | { type: "toggleStar"; id: string }
  | { type: "add"; thread: Thread }
  | { type: "append"; id: string; message: Message };

function patch(threads: Thread[], id: string, change: (thread: Thread) => Partial<Thread>) {
  return threads.map((thread) => (thread.id === id ? { ...thread, ...change(thread) } : thread));
}

export function mailboxReducer(threads: Thread[], action: MailboxAction): Thread[] {
  switch (action.type) {
    case "move":
      return patch(threads, action.id, () => ({ folder: action.folder }));
    case "setUnread":
      return patch(threads, action.id, () => ({ unread: action.unread }));
    case "toggleStar":
      return patch(threads, action.id, (thread) => ({ starred: !thread.starred }));
    case "add":
      return [action.thread, ...threads];
    case "append":
      return patch(threads, action.id, (thread) => ({
        messages: [...thread.messages, action.message],
      }));
  }
}
