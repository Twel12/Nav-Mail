import type { Draft, Message, Person, Thread } from "@/types/mail";

export function createMessage(from: Person, to: Person[], body: string): Message {
  return { id: crypto.randomUUID(), from, to, date: Date.now(), body };
}

export function createSentThread(draft: Draft, from: Person): Thread {
  return {
    id: crypto.randomUUID(),
    subject: draft.subject || "(no subject)",
    labels: [],
    folder: "sent",
    unread: false,
    starred: false,
    messages: [createMessage(from, [{ name: draft.to, email: draft.to }], draft.body)],
  };
}

export function replyRecipient(thread: Thread, account: Person): Person {
  const other = thread.messages.find((message) => message.from.email !== account.email);
  return other?.from ?? thread.messages[0].to[0];
}
