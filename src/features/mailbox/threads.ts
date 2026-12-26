import { parseAddresses } from "@/lib/addresses";
import { snippet } from "@/lib/format";
import type {
  Account,
  Category,
  Draft,
  Message,
  Person,
  Reminder,
  Thread,
  ThreadChange,
} from "@/types/mail";

export type ThreadState = Pick<Thread, "id" | "folder" | "unread" | "starred" | "reminder">;

export function applyChange(thread: Thread, change: ThreadChange): Thread {
  return { ...thread, ...change };
}

export function sentBy(thread: Thread, email: string) {
  const sender = email.toLowerCase();
  return thread.messages.some((message) => message.from.email.toLowerCase() === sender);
}

export function categoryOf(thread: Thread, categories: Category[]) {
  return categories.find((category) => thread.labels.includes(category.label));
}

export function withCategory(thread: Thread, category: Category, categories: Category[]): Thread {
  const others = new Set(categories.map((c) => c.label));
  return {
    ...thread,
    labels: [...thread.labels.filter((label) => !others.has(label)), category.label],
  };
}

export function stateOf({ id, folder, unread, starred, reminder }: Thread): ThreadState {
  return { id, folder, unread, starred, reminder };
}

export function changeBack(thread: Thread, state: ThreadState): ThreadChange | null {
  const change: ThreadChange = {};
  if (thread.folder !== state.folder) change.folder = state.folder;
  if (thread.unread !== state.unread) change.unread = state.unread;
  if (thread.starred !== state.starred) change.starred = state.starred;
  return Object.keys(change).length ? change : null;
}

export function restoreState(
  thread: Thread,
  state: ThreadState,
): { change: ThreadChange | null; reminder?: Reminder } {
  if (!state.reminder || thread.reminder) return { change: changeBack(thread, state) };
  const folder = state.reminder.due ? thread.folder : state.folder;
  return { change: changeBack(thread, { ...state, folder }), reminder: state.reminder };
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

export function withoutBodies(thread: Thread): Thread {
  return {
    ...thread,
    messages: thread.messages.map((message) => ({ ...message, body: undefined })),
  };
}

export function createMessage(from: Person, draft: Draft): Message {
  return {
    id: crypto.randomUUID(),
    from,
    to: parseAddresses(draft.to),
    cc: parseAddresses(draft.cc),
    bcc: parseAddresses(draft.bcc),
    replyTo: [],
    date: Date.now(),
    snippet: snippet(draft.body),
    hasAttachments: draft.attachments.length > 0,
    body: {
      text: draft.body,
      html: draft.html || null,
      attachments: draft.attachments.map(({ filename, mimeType, size }) => ({
        id: crypto.randomUUID(),
        filename,
        mimeType,
        size,
      })),
    },
  };
}

export function createSentThread(draft: Draft, from: Account): Thread {
  return {
    id: crypto.randomUUID(),
    account: from.id,
    subject: draft.subject || "(no subject)",
    labels: [],
    folder: "sent",
    unread: false,
    starred: false,
    messages: [createMessage(from, draft)],
  };
}

export function needsBodies(thread: Thread) {
  return thread.messages.some((message) => !message.body);
}
