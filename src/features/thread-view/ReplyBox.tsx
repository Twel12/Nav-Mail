import { CalendarClock, Pencil } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { AttachButton, DraftAttachmentList } from "@/features/composer/DraftAttachmentList";
import { RecipientFields } from "@/features/composer/RecipientFields";
import { SignaturePreview } from "@/features/composer/SignaturePreview";
import { useDraftAttachments } from "@/features/composer/useDraftAttachments";
import { useDraftAutosave } from "@/features/composer/useDraftAutosave";
import { useFileDrop } from "@/features/composer/useFileDrop";
import { BlockEditor, type BlockEditorHandle } from "@/features/editor/BlockEditor";
import { ListButtons } from "@/features/editor/ListButtons";
import { type Block, blocksToHtml, blocksToText, textToBlocks } from "@/features/editor/blocks";
import { LaterPicker } from "@/features/later/LaterPicker";
import {
  forwardBody,
  forwardedText,
  forwardHtml,
  type ReplyMode,
  replyFields,
  savedFields,
} from "@/features/mailbox/replies";
import { accountOf, lastMessage } from "@/features/mailbox/selectors";
import { needsBodies } from "@/features/mailbox/threads";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { hasRecipients, recipientSummary, trimRecipients } from "@/lib/addresses";
import { cx } from "@/lib/cx";
import { keyLabel } from "@/lib/keys";
import type { Draft, ResumableDraft, Thread } from "@/types/mail";
import { replyModes } from "./replyModes";

interface Props {
  thread: Thread;
  mode: ReplyMode;
  saved?: ResumableDraft;
  onClose: () => void;
}

export function ReplyBox({ thread, mode, saved, onClose }: Props) {
  const { accounts, send, sendLater } = useMailbox();
  const [picking, setPicking] = useState(false);
  const [fields, setFields] = useState(() =>
    saved ? savedFields(saved) : replyFields(thread, accountOf(accounts, thread), mode),
  );
  const [editing, setEditing] = useState(
    () => (mode === "forward" && !saved) || !hasRecipients(fields),
  );
  const [blocks, setBlocks] = useState<Block[]>(() => textToBlocks(saved?.text ?? ""));
  const forwarding = mode === "forward" && !saved ? lastMessage(thread) : null;
  const files = useDraftAttachments(saved?.attachments);
  const drop = useFileDrop(files.add);
  const editor = useRef<BlockEditorHandle>(null);
  const note = blocksToText(blocks);
  const hasContent = note !== "" || files.attachments.length > 0;
  const bodiesReady = !needsBodies(thread);
  const canSend = hasRecipients(fields) && files.ready && (forwarding ? bodiesReady : hasContent);
  const { label, icon: Icon } = replyModes[mode];

  const message = useMemo((): Draft | null => {
    if (forwarding && !bodiesReady) return null;
    const noteHtml = blocksToHtml(blocks);
    return {
      ...fields,
      ...trimRecipients(fields),
      body: forwarding ? forwardBody(note, forwarding, thread.subject) : note,
      html: forwarding ? forwardHtml(noteHtml, forwarding, thread.subject) : noteHtml,
      attachments: files.attachments,
    };
  }, [forwarding, bodiesReady, blocks, fields, note, thread.subject, files.attachments]);
  const draft = useDraftAutosave(hasContent ? message : null, thread.account, thread.id, saved?.id);

  const submit = () => {
    if (!canSend || !message) return;
    draft.take().then((draftId) => send(thread.account, message, thread.id, draftId));
    onClose();
  };

  const schedule = (sendAt: number) => {
    if (!canSend || !message) return;
    draft.take().then((draftId) => sendLater(thread.account, message, thread.id, draftId, sendAt));
    onClose();
  };

  const discard = () => {
    draft.discard();
    onClose();
  };

  return (
    <div
      className={cx("reply-box", drop.over && "dropping-files")}
      {...drop.props}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="reply-box__mode">
        <Icon size={14} /> {label}
      </div>
      {editing ? (
        <RecipientFields
          value={fields}
          onChange={(recipients) => setFields({ ...fields, ...recipients })}
          autoFocus
        />
      ) : (
        <button
          type="button"
          className="reply-box__recipients"
          title="Edit recipients"
          onClick={() => setEditing(true)}
        >
          <span className="reply-box__summary">
            {recipientSummary(fields).map(([field, names]) => (
              <span key={field} className="reply-box__line">
                <span className="reply-box__label">{field}</span> {names}
              </span>
            ))}
          </span>
          <Pencil size={13} />
        </button>
      )}
      <BlockEditor
        ref={editor}
        blocks={blocks}
        onChange={setBlocks}
        placeholder={
          forwarding
            ? "Add a note, or press '/' for commands…"
            : "Write a reply, or press '/' for commands…"
        }
        autoFocus={!editing}
      />
      <SignaturePreview account={thread.account} />
      {forwarding && (
        <pre className="reply-box__forwarded">{forwardedText(forwarding, thread.subject)}</pre>
      )}
      <DraftAttachmentList {...files} />
      <div className="reply-box__footer">
        <ListButtons editor={editor} />
        <AttachButton onFiles={files.add} />
        <div className="reply-box__spacer" />
        <Button onClick={discard}>Discard</Button>
        <IconButton
          icon={CalendarClock}
          label="Send later"
          onClick={() => setPicking(true)}
          disabled={!canSend}
        />
        <Button variant="primary" onClick={submit} disabled={!canSend}>
          Send <kbd>{keyLabel("mod+enter")}</kbd>
        </Button>
      </div>
      {picking && (
        <LaterPicker
          title="Send later…"
          action="Schedule"
          onPick={schedule}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}
