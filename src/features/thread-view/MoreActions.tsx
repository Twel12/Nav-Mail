import { Ellipsis, Printer } from "lucide-react";
import { useState } from "react";
import { ContextMenu, type MenuItem } from "@/components/ContextMenu";
import { IconButton } from "@/components/IconButton";
import { usePickCategory } from "@/features/categories/categoryContext";
import {
  blockAction,
  categoryAction,
  muteAction,
  reminderAction,
  type ThreadAction,
  threadActions,
  unsubscribeAction,
} from "@/features/mailbox/threadActions";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { usePickSnooze } from "@/features/snooze/snoozeContext";
import { printPage } from "@/lib/printPage";
import type { Thread } from "@/types/mail";

interface Props {
  thread: Thread;
  onAction: (threads: Thread[], action: ThreadAction) => void;
}

export function MoreActions({ thread, onAction }: Props) {
  const mailbox = useMailbox();
  const pickSnooze = usePickSnooze();
  const pickCategory = usePickCategory();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const spam = threadActions([thread], { ...mailbox, pickSnooze }).find((a) => a.id === "spam");
  const actions = [
    reminderAction(thread, mailbox.dropReminder),
    muteAction([thread], mailbox.mute),
    unsubscribeAction(thread, mailbox.unsubscribe),
    categoryAction(thread, mailbox.accounts, pickCategory),
  ].filter((action) => !!action);
  const blocking = [spam, blockAction(thread, mailbox)].filter((action) => !!action);

  const toItem = (action: ThreadAction): MenuItem => ({
    id: action.id,
    label: action.label,
    icon: action.icon,
    hotkey: action.hotkey,
    run: () => onAction([thread], action),
  });
  const print: MenuItem = {
    id: "print",
    label: "Print or save as PDF",
    icon: Printer,
    run: printPage,
  };

  return (
    <>
      <IconButton
        icon={Ellipsis}
        iconSize={17}
        label="More"
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
      />
      {anchor && (
        <ContextMenu
          x={anchor.left}
          y={anchor.bottom + 4}
          sections={[actions.map(toItem), [print], blocking.map(toItem)]}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  );
}
