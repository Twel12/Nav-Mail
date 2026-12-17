import { IconButton } from "@/components/IconButton";
import { cx } from "@/lib/cx";
import type { Thread } from "@/types/mail";
import { type ThreadAction, threadActions } from "./threadActions";
import { useMailbox } from "./useMailbox";
import "./ThreadActionButtons.css";

interface Props {
  threads: Thread[];
  iconSize?: number;
  className?: string;
  onAction: (threads: Thread[], action: ThreadAction) => void;
}

export function ThreadActionButtons({ threads, iconSize, className, onAction }: Props) {
  const mailbox = useMailbox();

  return (
    <div className={cx("thread-actions", className)}>
      {threadActions(threads, mailbox).map((action) => (
        <IconButton
          key={action.id}
          icon={action.icon}
          iconSize={iconSize}
          label={action.hotkey ? `${action.label} (${action.hotkey.toUpperCase()})` : action.label}
          className={cx(action.active && "thread-actions__active")}
          onClick={(e) => {
            e.stopPropagation();
            onAction(threads, action);
          }}
        />
      ))}
    </div>
  );
}
