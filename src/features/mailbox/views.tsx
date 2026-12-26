import {
  AlarmClock,
  Archive,
  CalendarClock,
  File,
  type LucideIcon,
  OctagonAlert,
  Search,
  Send,
  Star,
  Trash2,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { LabelDot } from "@/components/LabelTag";
import type { Account, Category, Label, Person, Thread, View } from "@/types/mail";
import { involves, matchesSearch } from "./selectors";

const inInbox =
  (labelId: string): View["matches"] =>
  (thread) =>
    thread.folder === "inbox" && thread.labels.includes(labelId);

export function categoryView({ id, name, icon, label }: Category): View {
  return { id, name, icon, matches: inInbox(label) };
}

type FolderId = "starred" | "snoozed" | "scheduled" | "drafts" | "sent" | "all" | "spam" | "trash";

const folders: [FolderId, string, LucideIcon][] = [
  ["starred", "Starred", Star],
  ["snoozed", "Snoozed", AlarmClock],
  ["scheduled", "Scheduled", CalendarClock],
  ["drafts", "Drafts", File],
  ["sent", "Sent", Send],
  ["all", "All mail", Archive],
  ["spam", "Spam", OctagonAlert],
  ["trash", "Trash", Trash2],
];

const snoozed: View["matches"] = (thread) => thread.snoozedUntil !== undefined;
const scheduled: View["matches"] = (thread) => thread.folder === "scheduled";

export function folderViews(
  matches: Record<Exclude<FolderId, "snoozed" | "scheduled">, View["matches"]>,
): View[] {
  const all = { ...matches, snoozed, scheduled };
  return folders.map(([id, name, Icon]) => ({
    id,
    name,
    icon: <Icon size={16} />,
    matches: all[id],
  }));
}

export function labelView(label: Label): View {
  return {
    id: `label:${label.account}:${label.id}`,
    name: label.name,
    icon: <LabelDot label={label} />,
    matches: (t) =>
      t.account === label.account &&
      t.labels.includes(label.id) &&
      t.folder !== "trash" &&
      t.folder !== "spam",
  };
}

export function accountView(account: Account): View {
  return {
    id: `account:${account.id}`,
    name: account.label || account.email,
    icon: <Avatar person={account} size={18} />,
    matches: (t) => t.account === account.id && t.folder === "inbox",
  };
}

export function personView(person: Person): View {
  return {
    id: `person:${person.email.toLowerCase()}`,
    name: person.name || person.email,
    icon: <Avatar person={person} size={18} />,
    matches: (t) => involves(t, person.email) && !["trash", "spam", "scheduled"].includes(t.folder),
  };
}

export function searchView(query: string, found: string[] = []): View {
  return {
    id: `search:${query}`,
    name: query,
    icon: <Search size={16} />,
    search: query,
    matches: (t) => matchesSearch(t, query, found),
  };
}

export interface ViewSection {
  title: string;
  views: View[];
  showUnread: boolean;
}

interface ViewSource {
  accounts: Account[];
  views: View[];
  folders: View[];
  labels: Label[];
}

export function viewSections({ accounts, views, folders, labels }: ViewSource): ViewSection[] {
  return [
    { title: "Views", views, showUnread: true },
    {
      title: "Accounts",
      views: accounts.length > 1 ? accounts.map(accountView) : [],
      showUnread: true,
    },
    { title: "Mailboxes", views: folders, showUnread: false },
    { title: "Labels", views: labels.map(labelView), showUnread: false },
  ].filter((section) => section.views.length > 0);
}

export function allViews(source: ViewSource) {
  return viewSections(source).flatMap((section) => section.views);
}

export function homeViewFor(
  thread: Thread,
  { views, folders }: Pick<ViewSource, "views" | "folders">,
) {
  return [...views, ...folders].find((view) => view.matches(thread))!;
}
