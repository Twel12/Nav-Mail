import type { Reminder, SendOptions, Thread } from "@/types/mail";

export function withReminder(thread: Thread, reminder: Reminder | undefined): Thread {
  if (!reminder) return thread;
  return { ...thread, reminder, folder: reminder.due ? "inbox" : thread.folder };
}

export function endsReminder(reminder: Reminder, folder: Thread["folder"]) {
  return reminder.due || folder === "trash" || folder === "spam";
}

export function remindAfterSending(options: SendOptions, sendAt: number, now: number): SendOptions {
  const { remindAt } = options;
  if (!remindAt || remindAt > sendAt) return options;
  return { ...options, remindAt: sendAt + Math.max(remindAt - now, 0) };
}
