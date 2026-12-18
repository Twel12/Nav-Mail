import { CalendarDays, Inbox, Newspaper, Plane, Receipt, Users } from "lucide-react";
import { categoryView, folderViews } from "@/features/mailbox/views";
import type { Category, View } from "@/types/mail";

export const demoCategories: Category[] = [
  { id: "team", label: "team", name: "Team", icon: <Users size={16} /> },
  { id: "calendar", label: "calendar", name: "Calendar", icon: <CalendarDays size={16} /> },
  { id: "travel", label: "travel", name: "Travel", icon: <Plane size={16} /> },
  { id: "receipts", label: "receipt", name: "Receipts", icon: <Receipt size={16} /> },
  { id: "newsletters", label: "newsletter", name: "Newsletters", icon: <Newspaper size={16} /> },
];

export const demoViews: View[] = [
  { id: "inbox", name: "Inbox", icon: <Inbox size={16} />, matches: (t) => t.folder === "inbox" },
  ...demoCategories.map(categoryView),
];

export const demoFolders: View[] = folderViews({
  starred: (t) => t.starred && t.folder !== "trash" && t.folder !== "spam",
  drafts: (t) => t.folder === "drafts",
  sent: (t) => t.folder === "sent",
  all: (t) => !["trash", "spam", "drafts", "scheduled"].includes(t.folder),
  spam: (t) => t.folder === "spam",
  trash: (t) => t.folder === "trash",
});
