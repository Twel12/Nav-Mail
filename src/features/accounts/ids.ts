import type { Message, Thread } from "@/types/mail";

export type StoredThread = Omit<Thread, "account">;

export function tagId(account: string, id: string) {
  return `${account}:${id}`;
}

export function splitId(id: string) {
  const at = id.indexOf(":");
  return { account: id.slice(0, at), id: id.slice(at + 1) };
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
