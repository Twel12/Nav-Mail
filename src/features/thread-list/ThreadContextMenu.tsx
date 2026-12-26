import { PanelRightOpen } from "lucide-react";
import { ContextMenu, type MenuItem } from "@/components/ContextMenu";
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
import type { Thread } from "@/types/mail";

interface Props {
  threads: Thread[];
  x: number;
  y: number;
  onOpen: (id: string) => void;
  onAction: (threads: Thread[], action: ThreadAction) => void;
  onClose: () => void;
}

export function ThreadContextMenu({ threads, x, y, onOpen, onAction, onClose }: Props) {
  const mailbox = useMailbox();
  const pickSnooze = usePickSnooze();
  const [thread] = threads;
  const single = threads.length === 1;
  const pickCategory = usePickCategory();
  const block = single && blockAction(thread, mailbox);
  const category = single && categoryAction(thread, mailbox.accounts, pickCategory);
  const unsubscribe = single && unsubscribeAction(thread, mailbox.unsubscribe);
  const reminder = single && reminderAction(thread, mailbox.dropReminder);
  const mute = muteAction(threads, mailbox.mute);
  const actions = threadActions(threads, { ...mailbox, pickSnooze }).map(toItem);
  const open: MenuItem = {
    id: "open",
    label: "Open",
    icon: PanelRightOpen,
    run: () => onOpen(thread.id),
  };

  function toItem(action: ThreadAction): MenuItem & { removes: boolean } {
    return {
      id: action.id,
      label: action.label,
      icon: action.icon,
      hotkey: action.hotkey,
      danger: action.id === "trash",
      removes: action.removes,
      run: () => onAction(threads, action),
    };
  }

  return (
    <ContextMenu
      x={x}
      y={y}
      sections={[
        single ? [open] : [],
        actions.filter((action) => !action.removes),
        actions.filter((action) => action.removes),
        [reminder, mute, unsubscribe, category, block].filter((action) => !!action).map(toItem),
      ]}
      onClose={onClose}
    />
  );
}
