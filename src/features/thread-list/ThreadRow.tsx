import { Paperclip, Square, SquareCheck, Star } from "lucide-react";
import { memo, type MouseEvent, useEffect, useRef } from "react";
import { LabelTag } from "@/components/LabelTag";
import { cx } from "@/lib/cx";
import { formatListDate, formatLaterTime } from "@/lib/format";
import {
  accountOf,
  hasAttachments,
  lastMessage,
  latestDraft,
  listDate,
  senders,
  threadLabels,
} from "@/features/mailbox/selectors";
import { ThreadActionButtons } from "@/features/mailbox/ThreadActionButtons";
import type { ThreadAction } from "@/features/mailbox/threadActions";
import type { Account, Label, Thread } from "@/types/mail";

export interface RowHandlers {
  click: (event: MouseEvent, id: string) => void;
  check: (event: MouseEvent, id: string) => void;
  menu: (event: MouseEvent, id: string) => void;
  action: (threads: Thread[], action: ThreadAction) => void;
}

interface Props {
  thread: Thread;
  accounts: Account[];
  labels: Label[];
  selected: boolean;
  checked: boolean;
  open: boolean;
  menuOpen: boolean;
  handlers: RowHandlers;
}

export const ThreadRow = memo(function ThreadRow({
  thread,
  accounts,
  labels,
  selected,
  checked,
  open,
  menuOpen,
  handlers,
}: Props) {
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
      onClick={(e) => handlers.click(e, thread.id)}
      onContextMenu={(e) => handlers.menu(e, thread.id)}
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
            handlers.check(e, thread.id);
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
            {thread.reminder?.due && <span className="thread-row__draft">No reply</span>}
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
        {thread.held
          ? "They replied first"
          : later
            ? formatLaterTime(later)
            : formatListDate(listDate(thread))}
      </span>
      <ThreadActionButtons
        threads={[thread]}
        iconSize={15}
        className="thread-row__actions"
        onAction={handlers.action}
      />
    </div>
  );
});
