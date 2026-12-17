import { folderViews, inInbox } from "@/features/mailbox/views";
import type { View } from "@/types/mail";

export const demoViews: View[] = [
  { id: "inbox", name: "Inbox", icon: "📥", matches: (t) => t.folder === "inbox" },
  { id: "team", name: "Team", icon: "👥", matches: inInbox("team") },
  { id: "calendar", name: "Calendar", icon: "📅", matches: inInbox("calendar") },
  { id: "travel", name: "Travel", icon: "✈️", matches: inInbox("travel") },
  { id: "receipts", name: "Receipts", icon: "🧾", matches: inInbox("receipt") },
  { id: "newsletters", name: "Newsletters", icon: "📰", matches: inInbox("newsletter") },
];

export const demoFolders: View[] = folderViews({
  starred: (t) => t.starred && t.folder !== "trash",
  drafts: (t) => t.folder === "drafts",
  sent: (t) => t.folder === "sent",
  all: (t) => t.folder !== "trash" && t.folder !== "drafts",
  trash: (t) => t.folder === "trash",
});
