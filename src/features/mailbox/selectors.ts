import { parseAddresses, typedAddress } from "@/lib/addresses";
import { dateGroup } from "@/lib/format";
import type { Account, Label, Person, Thread, View } from "@/types/mail";

export function accountOf(accounts: Account[], thread: Thread) {
  return accounts.find((account) => account.id === thread.account)!;
}

export function lastMessage(thread: Thread) {
  const sent = thread.messages.filter((message) => !message.draft);
  return (sent.length ? sent : thread.messages).at(-1)!;
}

export function listDate(thread: Thread) {
  const { date } = lastMessage(thread);
  return thread.reminder?.due ? Math.max(thread.reminder.at, date) : date;
}

export function latestDraft(thread: Thread) {
  return thread.messages.filter((message) => message.draft).at(-1);
}

export function isDraftOnly(thread: Thread) {
  return thread.messages.every((message) => message.draft);
}

export function hasAttachments(thread: Thread) {
  return thread.messages.some((message) => message.hasAttachments);
}

export function canReportSpam(thread: Thread) {
  return thread.folder === "inbox" || thread.folder === "archive";
}

export function correspondent(thread: Thread, accountEmail: string): Person | undefined {
  for (let i = thread.messages.length - 1; i >= 0; i--) {
    const { from } = thread.messages[i];
    if (from.email.toLowerCase() !== accountEmail.toLowerCase()) return from;
  }
}

export function involves(thread: Thread, email: string) {
  const address = email.toLowerCase();
  return thread.messages.some((message) =>
    [message.from, ...message.to, ...message.cc].some((p) => p.email.toLowerCase() === address),
  );
}

export function contacts(threads: Thread[], ownEmails: string[]): Person[] {
  const own = new Set(ownEmails.map((email) => email.toLowerCase()));
  const seen = new Map<string, { person: Person; count: number }>();
  for (const { messages } of threads) {
    for (const message of messages) {
      for (const person of [message.from, ...message.to, ...message.cc]) {
        const key = person.email.toLowerCase();
        if (own.has(key)) continue;
        const entry = seen.get(key);
        if (!entry) seen.set(key, { person, count: 1 });
        else {
          entry.count++;
          if (!entry.person.name || entry.person.name.toLowerCase() === key) entry.person = person;
        }
      }
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count).map((entry) => entry.person);
}

export function matchesPerson(person: Person, query: string) {
  const name = person.name.toLowerCase();
  return (
    name.startsWith(query) ||
    name.split(/\s+/).some((word) => word.startsWith(query)) ||
    person.email.toLowerCase().startsWith(query)
  );
}

export function recipientSuggestions(people: Person[], value: string) {
  const query = typedAddress(value).toLowerCase();
  if (!query) return [];
  const chosen = new Set(parseAddresses(value).map((person) => person.email.toLowerCase()));
  return people
    .filter((person) => !chosen.has(person.email.toLowerCase()) && matchesPerson(person, query))
    .slice(0, 5);
}

function matchesText(thread: Thread, query: string) {
  return (
    thread.subject.toLowerCase().includes(query) ||
    thread.messages.some(
      (m) => m.from.name.toLowerCase().includes(query) || m.snippet.toLowerCase().includes(query),
    )
  );
}

export function matchesSearch(thread: Thread, query: string, found: string[]) {
  return (
    thread.folder !== "trash" &&
    (matchesText(thread, query.toLowerCase()) || found.includes(thread.id))
  );
}

export function threadsInView(threads: Thread[], view: View) {
  return threads
    .filter(view.matches)
    .map((thread) => ({ thread, date: listDate(thread) }))
    .sort((a, b) => b.date - a.date)
    .map(({ thread }) => thread);
}

export function unreadCount(threads: Thread[], view: View) {
  return threads.filter((thread) => thread.unread && view.matches(thread)).length;
}

export function groupByDate(threads: Thread[]) {
  const groups = new Map<string, Thread[]>();
  for (const thread of threads) {
    const group = dateGroup(listDate(thread));
    const items = groups.get(group);
    if (items) items.push(thread);
    else groups.set(group, [thread]);
  }
  return [...groups];
}

export function neighbor(threads: Thread[], id: string, leaving: Set<string> = new Set([id])) {
  const index = threads.findIndex((thread) => thread.id === id);
  if (index === -1) return undefined;
  const staying = (thread: Thread) => !leaving.has(thread.id);
  return threads.slice(index + 1).find(staying) ?? threads.slice(0, index).reverse().find(staying);
}

export function rangeIds(threads: Thread[], from: string, to: string) {
  const a = threads.findIndex((thread) => thread.id === from);
  const b = threads.findIndex((thread) => thread.id === to);
  if (a === -1) return [to];
  return threads.slice(Math.min(a, b), Math.max(a, b) + 1).map((thread) => thread.id);
}

export function threadLabels(labels: Label[], thread: Thread) {
  return labels.filter(
    (label) => label.account === thread.account && thread.labels.includes(label.id),
  );
}

export function senders(thread: Thread, accountEmail: string) {
  const names: string[] = [];
  for (const { from, draft } of thread.messages) {
    if (draft) continue;
    const name = from.email === accountEmail ? "Me" : from.name;
    if (!names.includes(name)) names.push(name);
  }
  if (names.length === 1) return names[0];
  return names.map((name) => name.split(" ")[0]).join(", ");
}
