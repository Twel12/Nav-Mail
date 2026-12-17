import { snippet } from "@/lib/format";
import type { Draft, Message, Person, Thread, ThreadChange } from "@/types/mail";

export function applyChange(thread: Thread, change: ThreadChange): Thread {
  return { ...thread, ...change };
}

export function mergeBodies(previous: Thread | undefined, next: Thread): Thread {
  if (!previous) return next;
  const bodies = new Map(previous.messages.map((message) => [message.id, message.body]));
  return {
    ...next,
    messages: next.messages.map((message) => ({
      ...message,
      body: message.body ?? bodies.get(message.id),
    })),
  };
}

export function createMessage(from: Person, to: Person[], text: string): Message {
  return {
    id: crypto.randomUUID(),
    from,
    to,
    date: Date.now(),
    snippet: snippet(text),
    body: { text, html: null },
  };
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

export function needsBodies(thread: Thread) {
  return thread.messages.some((message) => !message.body);
}
