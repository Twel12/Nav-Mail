import { IconButton } from "@/components/IconButton";
import { usePickSnooze } from "@/features/snooze/snoozeContext";
import { cx } from "@/lib/cx";
import type { Thread } from "@/types/mail";
import { type ThreadAction, threadActions } from "./threadActions";
import { useThreadOperations } from "./useMailbox";
import "./ThreadActionButtons.css";

interface Props {
  threads: Thread[];
  iconSize?: number;
  className?: string;
  hide?: ThreadAction["id"][];
  onAction: (threads: Thread[], action: ThreadAction) => void;
}

export function ThreadActionButtons({ threads, iconSize, className, hide = [], onAction }: Props) {
  const operations = useThreadOperations();
  const pickSnooze = usePickSnooze();

  return (
    <div className={cx("thread-actions", className)}>
      {threadActions(threads, { ...operations, pickSnooze })
        .filter((action) => !hide.includes(action.id))
        .map((action) => (
          <IconButton
            key={action.id}
            icon={action.icon}
            iconSize={iconSize}
            label={
              action.hotkey ? `${action.label} (${action.hotkey.toUpperCase()})` : action.label
            }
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
