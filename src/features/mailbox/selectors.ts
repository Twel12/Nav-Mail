import { dateGroup } from "@/lib/format";
import type { Label, Thread, View } from "@/types/mail";

export function lastMessage(thread: Thread) {
  return thread.messages[thread.messages.length - 1];
}

export function hasAttachments(thread: Thread) {
  return thread.messages.some((message) => message.hasAttachments);
}

export function threadsInView(threads: Thread[], view: View) {
  return threads.filter(view.matches).sort((a, b) => lastMessage(b).date - lastMessage(a).date);
}

export function unreadCount(threads: Thread[], view: View) {
  return threads.filter((thread) => thread.unread && view.matches(thread)).length;
}

export function groupByDate(threads: Thread[]) {
  const groups = new Map<string, Thread[]>();
  for (const thread of threads) {
    const group = dateGroup(lastMessage(thread).date);
    groups.set(group, [...(groups.get(group) ?? []), thread]);
  }
  return [...groups];
}

export function neighbor(threads: Thread[], id: string) {
  const index = threads.findIndex((thread) => thread.id === id);
  return threads[index + 1] ?? threads[index - 1];
}

export function threadLabels(labels: Label[], thread: Thread) {
  return labels.filter((label) => thread.labels.includes(label.id));
}

export function senders(thread: Thread, accountEmail: string) {
  const names: string[] = [];
  for (const { from } of thread.messages) {
    const name = from.email === accountEmail ? "Me" : from.name;
    if (!names.includes(name)) names.push(name);
  }
  if (names.length === 1) return names[0];
  return names.map((name) => name.split(" ")[0]).join(", ");
}
