import { Paperclip, Square, SquareCheck, Star } from "lucide-react";
import { type MouseEvent, useEffect, useRef } from "react";
import { LabelTag } from "@/components/LabelTag";
import { cx } from "@/lib/cx";
import { formatListDate, formatLaterTime } from "@/lib/format";
import {
  accountOf,
  hasAttachments,
  lastMessage,
  latestDraft,
  senders,
  threadLabels,
} from "@/features/mailbox/selectors";
import { ThreadActionButtons } from "@/features/mailbox/ThreadActionButtons";
import type { ThreadAction } from "@/features/mailbox/threadActions";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Thread } from "@/types/mail";

interface Props {
  thread: Thread;
  selected: boolean;
  checked: boolean;
  open: boolean;
  menuOpen: boolean;
  onClick: (event: MouseEvent) => void;
  onCheck: (event: MouseEvent) => void;
  onAction: (threads: Thread[], action: ThreadAction) => void;
  onContextMenu: (event: MouseEvent) => void;
}

export function ThreadRow({
  thread,
  selected,
  checked,
  open,
  menuOpen,
  onClick,
  onCheck,
  onAction,
  onContextMenu,
}: Props) {
  const { accounts, labels } = useMailbox();
  const ref = useRef<HTMLDivElement>(null);
  const last = lastMessage(thread);
  const sentCount = thread.messages.filter((message) => !message.draft).length;

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const later = thread.snoozedUntil ?? thread.scheduledAt;

  return (
    <div
      ref={ref}
      className={cx(
        "thread-row",
        thread.unread && "is-unread",
        selected && "is-selected",
        checked && "is-checked",
        open && "is-open",
        menuOpen && "is-menu-open",
      )}
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      <span className="thread-row__lead">
        <span className="thread-row__dot" />
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          aria-label="Select"
          className="thread-row__check"
          onClick={(e) => {
            e.stopPropagation();
            onCheck(e);
          }}
        >
          {checked ? <SquareCheck size={16} /> : <Square size={16} />}
        </button>
      </span>
      <span className="thread-row__sender">
        {thread.folder === "scheduled" ? (
          `To: ${last.to.map((person) => person.name || person.email).join(", ")}`
        ) : (
          <>
            {senders(thread, accountOf(accounts, thread).email)}
            {latestDraft(thread) && <span className="thread-row__draft">Draft</span>}
          </>
        )}
        {sentCount > 1 && <span className="thread-row__n">{sentCount}</span>}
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
        {later ? formatLaterTime(later) : formatListDate(last.date)}
      </span>
      <ThreadActionButtons
        threads={[thread]}
        iconSize={15}
        className="thread-row__actions"
        onAction={onAction}
      />
    </div>
  );
}
