import { Archive, File, Send, Star, Trash2 } from "lucide-react";
import { LabelDot } from "@/components/LabelTag";
import type { Label, Thread, View } from "@/types/mail";

const inInbox =
  (labelId: string): View["matches"] =>
  (thread) =>
    thread.folder === "inbox" && thread.labels.includes(labelId);

export const smartViews: View[] = [
  { id: "inbox", name: "Inbox", icon: "📥", matches: (t) => t.folder === "inbox" },
  { id: "team", name: "Team", icon: "👥", matches: inInbox("team") },
  { id: "calendar", name: "Calendar", icon: "📅", matches: inInbox("calendar") },
  { id: "travel", name: "Travel", icon: "✈️", matches: inInbox("travel") },
  { id: "receipts", name: "Receipts", icon: "🧾", matches: inInbox("receipt") },
  { id: "newsletters", name: "Newsletters", icon: "📰", matches: inInbox("newsletter") },
];

export const folderViews: View[] = [
  {
    id: "starred",
    name: "Starred",
    icon: <Star size={16} />,
    matches: (t) => t.starred && t.folder !== "trash",
  },
  { id: "drafts", name: "Drafts", icon: <File size={16} />, matches: (t) => t.folder === "drafts" },
  { id: "sent", name: "Sent", icon: <Send size={16} />, matches: (t) => t.folder === "sent" },
  {
    id: "all",
    name: "All mail",
    icon: <Archive size={16} />,
    matches: (t) => t.folder !== "trash" && t.folder !== "drafts",
  },
  { id: "trash", name: "Trash", icon: <Trash2 size={16} />, matches: (t) => t.folder === "trash" },
];

export function labelView(label: Label): View {
  return {
    id: `label:${label.id}`,
    name: label.name,
    icon: <LabelDot label={label} />,
    matches: (t) => t.labels.includes(label.id) && t.folder !== "trash",
  };
}

export interface ViewSection {
  title: string;
  views: View[];
  showUnread: boolean;
}

export function viewSections(labels: Label[]): ViewSection[] {
  return [
    { title: "Views", views: smartViews, showUnread: true },
    { title: "Mailboxes", views: folderViews, showUnread: false },
    { title: "Labels", views: labels.map(labelView), showUnread: false },
  ];
}

export function homeViewFor(thread: Thread) {
  return [...smartViews, ...folderViews].find((view) => view.matches(thread))!;
}
