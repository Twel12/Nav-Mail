import type { Message, Reminder, ScheduledMessage, Thread } from "@/types/mail";

export type StoredThread = Omit<Thread, "account">;
export type StoredScheduled = Omit<ScheduledMessage, "account">;

export function tagId(account: string, id: string) {
  return `${account}:${id}`;
}

export function splitId(id: string) {
  const at = id.indexOf(":");
  return { account: id.slice(0, at), id: id.slice(at + 1) };
}

export function idsByAccount(threadIds: string[]) {
  const byAccount = new Map<string, string[]>();
  for (const threadId of threadIds) {
    const { account, id } = splitId(threadId);
    const ids = byAccount.get(account);
    if (ids) ids.push(id);
    else byAccount.set(account, [id]);
  }
  return byAccount;
}

export function tagThread(account: string, thread: StoredThread): Thread {
  return {
    ...thread,
    id: tagId(account, thread.id),
    account,
    messages: thread.messages.map((message): Message => ({
      ...message,
      id: tagId(account, message.id),
    })),
  };
}

export function tagReminder(account: string, reminder: Reminder): Reminder {
  return { ...reminder, threadId: tagId(account, reminder.threadId) };
}

export function tagScheduled(account: string, item: StoredScheduled): ScheduledMessage {
  return {
    ...item,
    id: tagId(account, item.id),
    account,
    threadId: item.threadId && tagId(account, item.threadId),
  };
}
