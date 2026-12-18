import { ArrowLeft, ChevronDown, ChevronsRight, ChevronUp, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { IconButton } from "@/components/IconButton";
import { LabelTag } from "@/components/LabelTag";
import { accountOf, lastMessage, latestDraft, threadLabels } from "@/features/mailbox/selectors";
import { canReplyAll, type ReplyMode } from "@/features/mailbox/replies";
import { needsBodies } from "@/features/mailbox/threads";
import { ThreadActionButtons } from "@/features/mailbox/ThreadActionButtons";
import { usePickCategory } from "@/features/categories/categoryContext";
import {
  blockAction,
  categoryAction,
  muteAction,
  type ThreadAction,
  unsubscribeAction,
} from "@/features/mailbox/threadActions";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Theme } from "@/features/theme/useTheme";
import { useHotkeys } from "@/hooks/useHotkeys";
import { printPage } from "@/lib/printPage";
import type { ResumableDraft, Thread } from "@/types/mail";
import { MessageItem } from "./MessageItem";
import { ReplyActions } from "./ReplyActions";
import { ReplyBox } from "./ReplyBox";
import { replyModes } from "./replyModes";
import "./ThreadView.css";

interface Props {
  thread: Thread;
  onClose: () => void;
  onStep: (direction: 1 | -1) => void;
  onAction: (threads: Thread[], action: ThreadAction) => void;
  hotkeysEnabled: boolean;
  theme: Theme;
  resume?: ResumableDraft;
}

export function ThreadView({
  thread,
  onClose,
  onStep,
  onAction,
  hotkeysEnabled,
  theme,
  resume,
}: Props) {
  const mailbox = useMailbox();
  const { accounts, labels, loadThread, openDraft } = mailbox;
  const block = blockAction(thread, mailbox);
  const category = categoryAction(thread, accounts, usePickCategory());
  const unsubscribe = unsubscribeAction(thread, mailbox.unsubscribe);
  const mute = muteAction([thread], mailbox.mute);
  const [toggled, setToggled] = useState<Set<string>>(() => new Set());
  const [replyMode, setReplyMode] = useState<ReplyMode | null>(resume ? "reply" : null);
  const [saved, setSaved] = useState(resume);
  const draft = latestDraft(thread);
  const modes = (Object.keys(replyModes) as ReplyMode[]).filter(
    (mode) => mode !== "replyAll" || canReplyAll(thread, accountOf(accounts, thread)),
  );
  useHotkeys(
    Object.fromEntries(modes.map((mode) => [replyModes[mode].hotkey, () => setReplyMode(mode)])),
    hotkeysEnabled && replyMode === null,
  );
  const tags = threadLabels(labels, thread);
  const missingBodies = needsBodies(thread);

  useEffect(() => {
    if (missingBodies) loadThread(thread.id);
  }, [thread.id, missingBodies, loadThread]);

  const lastId = lastMessage(thread).id;
  const isExpanded = (id: string) => (id === lastId) !== toggled.has(id);

  const resumeDraft = (messageId: string) =>
    openDraft(messageId).then((opened) => {
      if (!opened) return;
      setSaved(opened);
      setReplyMode("reply");
    });

  const closeReply = () => {
    setReplyMode(null);
    setSaved(undefined);
  };

  const toggle = (id: string) => {
    const next = new Set(toggled);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setToggled(next);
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
        <ThreadActionButtons threads={[thread]} iconSize={17} onAction={onAction} />
        <IconButton icon={Printer} iconSize={17} label="Print (⌘P)" onClick={printPage} />
        {mute && (
          <IconButton
            icon={mute.icon}
            iconSize={17}
            label={`${mute.label} (M)`}
            onClick={() => onAction([thread], mute)}
          />
        )}
        {unsubscribe && (
          <IconButton
            icon={unsubscribe.icon}
            iconSize={17}
            label={unsubscribe.label}
            onClick={() => onAction([thread], unsubscribe)}
          />
        )}
        {category && (
          <IconButton
            icon={category.icon}
            iconSize={17}
            label={category.label}
            onClick={category.run}
          />
        )}
        {block && (
          <IconButton
            icon={block.icon}
            iconSize={17}
            label={block.label}
            onClick={() => onAction([thread], block)}
          />
        )}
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

          {thread.messages
            .filter((message) => !message.draft)
            .map((message) => (
              <MessageItem
                key={message.id}
                message={message}
                expanded={isExpanded(message.id)}
                onToggle={() => toggle(message.id)}
                theme={theme}
              />
            ))}

          <div className="thread-view__reply">
            {replyMode ? (
              <ReplyBox thread={thread} mode={replyMode} saved={saved} onClose={closeReply} />
            ) : (
              <>
                {draft && (
                  <button
                    type="button"
                    className="thread-view__draft"
                    onClick={() => resumeDraft(draft.id)}
                  >
                    <span className="thread-view__draft-label">Draft</span>
                    <span className="thread-view__draft-snippet">{draft.snippet}</span>
                  </button>
                )}
                <ReplyActions modes={modes} onSelect={setReplyMode} />
              </>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
