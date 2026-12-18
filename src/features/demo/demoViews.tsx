import { CalendarDays, Inbox, Newspaper, Plane, Receipt, Users } from "lucide-react";
import { folderViews, inInbox } from "@/features/mailbox/views";
import type { View } from "@/types/mail";

export const demoViews: View[] = [
  { id: "inbox", name: "Inbox", icon: <Inbox size={16} />, matches: (t) => t.folder === "inbox" },
  { id: "team", name: "Team", icon: <Users size={16} />, matches: inInbox("team") },
  {
    id: "calendar",
    name: "Calendar",
    icon: <CalendarDays size={16} />,
    matches: inInbox("calendar"),
  },
  { id: "travel", name: "Travel", icon: <Plane size={16} />, matches: inInbox("travel") },
  { id: "receipts", name: "Receipts", icon: <Receipt size={16} />, matches: inInbox("receipt") },
  {
    id: "newsletters",
    name: "Newsletters",
    icon: <Newspaper size={16} />,
    matches: inInbox("newsletter"),
  },
];

export const demoFolders: View[] = folderViews({
  starred: (t) => t.starred && t.folder !== "trash" && t.folder !== "spam",
  drafts: (t) => t.folder === "drafts",
  sent: (t) => t.folder === "sent",
  all: (t) => !["trash", "spam", "drafts", "scheduled"].includes(t.folder),
  spam: (t) => t.folder === "spam",
  trash: (t) => t.folder === "trash",
});
