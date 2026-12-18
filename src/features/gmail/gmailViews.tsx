import { Inbox, Info, MessagesSquare, Tag, User, Users } from "lucide-react";
import { categoryView, folderViews } from "@/features/mailbox/views";
import type { Category, View } from "@/types/mail";

export const gmailCategories: Category[] = [
  { id: "personal", label: "CATEGORY_PERSONAL", name: "Personal", icon: <User size={16} /> },
  { id: "updates", label: "CATEGORY_UPDATES", name: "Updates", icon: <Info size={16} /> },
  { id: "promotions", label: "CATEGORY_PROMOTIONS", name: "Promotions", icon: <Tag size={16} /> },
  { id: "social", label: "CATEGORY_SOCIAL", name: "Social", icon: <Users size={16} /> },
  {
    id: "forums",
    label: "CATEGORY_FORUMS",
    name: "Forums",
    icon: <MessagesSquare size={16} />,
  },
];

export const gmailViews: View[] = [
  { id: "inbox", name: "Inbox", icon: <Inbox size={16} />, matches: (t) => t.folder === "inbox" },
  ...gmailCategories.map(categoryView),
];

const notJunk: View["matches"] = (t) => !["trash", "spam", "scheduled"].includes(t.folder);

export const gmailFolders: View[] = folderViews({
  starred: (t) => t.starred && notJunk(t),
  drafts: (t) => t.labels.includes("DRAFT") && notJunk(t),
  sent: (t) => t.labels.includes("SENT") && notJunk(t),
  all: notJunk,
  spam: (t) => t.folder === "spam",
  trash: (t) => t.folder === "trash",
});
