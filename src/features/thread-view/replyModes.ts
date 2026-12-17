import { Forward, type LucideIcon, Reply, ReplyAll } from "lucide-react";
import type { ReplyMode } from "@/features/mailbox/replies";

export const replyModes: Record<ReplyMode, { label: string; icon: LucideIcon; hotkey: string }> = {
  reply: { label: "Reply", icon: Reply, hotkey: "r" },
  replyAll: { label: "Reply all", icon: ReplyAll, hotkey: "a" },
  forward: { label: "Forward", icon: Forward, hotkey: "f" },
};
