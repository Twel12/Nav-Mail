import { Paperclip, Star } from "lucide-react";
import { type MouseEvent, useEffect, useRef } from "react";
import { LabelTag } from "@/components/LabelTag";
import { cx } from "@/lib/cx";
import { formatListDate } from "@/lib/format";
import { hasAttachments, lastMessage, senders, threadLabels } from "@/features/mailbox/selectors";
import { ThreadActionButtons } from "@/features/mailbox/ThreadActionButtons";
import type { ThreadAction } from "@/features/mailbox/threadActions";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Thread } from "@/types/mail";

interface Props {
  thread: Thread;
  selected: boolean;
  open: boolean;
  menuOpen: boolean;
  onOpen: (id: string) => void;
  onAction: (thread: Thread, action: ThreadAction) => void;
  onContextMenu: (event: MouseEvent) => void;
}

export function ThreadRow({
  thread,
  selected,
  open,
  menuOpen,
  onOpen,
  onAction,
  onContextMenu,
}: Props) {
  const { account, labels } = useMailbox();
  const ref = useRef<HTMLDivElement>(null);
  const last = lastMessage(thread);

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  return (
    <div
      ref={ref}
      className={cx(
        "thread-row",
        thread.unread && "is-unread",
        selected && "is-selected",
        open && "is-open",
        menuOpen && "is-menu-open",
      )}
      onClick={() => onOpen(thread.id)}
      onContextMenu={onContextMenu}
    >
      <span className="thread-row__dot" />
      <span className="thread-row__sender">
        {senders(thread, account.email)}
        {thread.messages.length > 1 && (
          <span className="thread-row__n">{thread.messages.length}</span>
        )}
      </span>
      <span className="thread-row__text">
        <span className="thread-row__subject">{thread.subject}</span>
        <span className="thread-row__snippet">{last.snippet}</span>
      </span>
      <span className="thread-row__labels">
        {threadLabels(labels, thread).map((label) => (
          <LabelTag key={label.id} label={label} />
        ))}
      </span>
      <span className="thread-row__date">
        {hasAttachments(thread) && (
          <Paperclip size={13} className="thread-row__clip" aria-label="Has attachments" />
        )}
        {thread.starred && <Star size={13} className="thread-row__star" />}
        {formatListDate(last.date)}
      </span>
      <ThreadActionButtons
        thread={thread}
        iconSize={15}
        className="thread-row__actions"
        onAction={onAction}
      />
    </div>
  );
}
