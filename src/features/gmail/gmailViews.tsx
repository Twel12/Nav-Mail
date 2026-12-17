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

const notTrash: View["matches"] = (t) => t.folder !== "trash";

export const gmailFolders: View[] = folderViews({
  starred: (t) => t.starred && notTrash(t),
  drafts: (t) => t.labels.includes("DRAFT") && notTrash(t),
  sent: (t) => t.labels.includes("SENT") && notTrash(t),
  all: notTrash,
  trash: (t) => t.folder === "trash",
});
