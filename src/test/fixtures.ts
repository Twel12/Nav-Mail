import type { Account, Message, Person, Thread } from "@/types/mail";

export const account: Account = {
  id: "acct",
  name: "Alex Morgan",
  email: "alex@example.com",
  kind: { type: "gmail" },
  label: "",
  notify: true,
};
export const maya: Person = { name: "Maya Chen", email: "maya@example.com" };
export const leo: Person = { name: "Leo Okafor", email: "leo@example.com" };

let count = 0;

export function makeMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: `m${++count}`,
    from: maya,
    to: [account],
    cc: [],
    bcc: [],
    replyTo: [],
    date: Date.UTC(2026, 11, 17, 12),
    snippet: "Hello",
    hasAttachments: false,
    body: { text: "Hello", html: null, attachments: [] },
    ...overrides,
  };
}

export function makeThread(overrides: Partial<Thread> = {}): Thread {
  return {
    id: `t${++count}`,
    account: account.id,
    subject: "Subject",
    messages: [makeMessage()],
    labels: [],
    folder: "inbox",
    unread: false,
    starred: false,
    ...overrides,
  };
}
