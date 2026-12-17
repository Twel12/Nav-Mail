import { ArrowLeft, ChevronDown, ChevronsRight, ChevronUp } from "lucide-react";
import { useEffect, useState } from "react";
import { IconButton } from "@/components/IconButton";
import { LabelTag } from "@/components/LabelTag";
import { lastMessage, threadLabels } from "@/features/mailbox/selectors";
import { needsBodies } from "@/features/mailbox/threads";
import { ThreadActionButtons } from "@/features/mailbox/ThreadActionButtons";
import type { ThreadAction } from "@/features/mailbox/threadActions";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Thread } from "@/types/mail";
import { MessageItem } from "./MessageItem";
import { ReplyBox } from "./ReplyBox";
import "./ThreadView.css";

interface Props {
  thread: Thread;
  onClose: () => void;
  onStep: (direction: 1 | -1) => void;
  onAction: (thread: Thread, action: ThreadAction) => void;
}

export function ThreadView({ thread, onClose, onStep, onAction }: Props) {
  const { labels, loadThread } = useMailbox();
  const [expanded, setExpanded] = useState(() => new Set([lastMessage(thread).id]));
  const tags = threadLabels(labels, thread);
  const missingBodies = needsBodies(thread);

  useEffect(() => {
    if (missingBodies) loadThread(thread.id);
  }, [thread.id, missingBodies, loadThread]);

  const toggle = (id: string) => {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
  };

  return (
    <section className="thread-view">
      <header className="thread-view__toolbar" data-tauri-drag-region>
        <IconButton
          icon={ChevronsRight}
          iconSize={18}
          label="Close (Esc)"
          className="thread-view__close"
          onClick={onClose}
        />
        <IconButton
          icon={ArrowLeft}
          iconSize={18}
          label="Back"
          className="thread-view__back"
          onClick={onClose}
        />
        <IconButton
          icon={ChevronUp}
          iconSize={18}
          label="Previous (K)"
          onClick={() => onStep(-1)}
        />
        <IconButton icon={ChevronDown} iconSize={18} label="Next (J)" onClick={() => onStep(1)} />
        <div className="thread-view__spacer" data-tauri-drag-region />
        <ThreadActionButtons thread={thread} iconSize={17} onAction={onAction} />
      </header>

      <div className="thread-view__scroll">
        <article className="thread-view__page">
          <h1 className="thread-view__subject">{thread.subject}</h1>
          {tags.length > 0 && (
            <div className="thread-view__labels">
              {tags.map((label) => (
                <LabelTag key={label.id} label={label} />
              ))}
            </div>
          )}

          {thread.messages.map((message) => (
            <MessageItem
              key={message.id}
              message={message}
              expanded={expanded.has(message.id)}
              onToggle={() => toggle(message.id)}
            />
          ))}

          <ReplyBox thread={thread} />
        </article>
      </div>
    </section>
  );
}
