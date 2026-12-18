import { Inbox, Info, MessagesSquare, Tag, User, Users } from "lucide-react";
import { folderViews, inInbox } from "@/features/mailbox/views";
import type { View } from "@/types/mail";

export const gmailViews: View[] = [
  { id: "inbox", name: "Inbox", icon: <Inbox size={16} />, matches: (t) => t.folder === "inbox" },
  {
    id: "personal",
    name: "Personal",
    icon: <User size={16} />,
    matches: inInbox("CATEGORY_PERSONAL"),
  },
  {
    id: "updates",
    name: "Updates",
    icon: <Info size={16} />,
    matches: inInbox("CATEGORY_UPDATES"),
  },
  {
    id: "promotions",
    name: "Promotions",
    icon: <Tag size={16} />,
    matches: inInbox("CATEGORY_PROMOTIONS"),
  },
  { id: "social", name: "Social", icon: <Users size={16} />, matches: inInbox("CATEGORY_SOCIAL") },
  {
    id: "forums",
    name: "Forums",
    icon: <MessagesSquare size={16} />,
    matches: inInbox("CATEGORY_FORUMS"),
  },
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
