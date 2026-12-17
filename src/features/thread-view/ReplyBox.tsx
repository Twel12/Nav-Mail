import { Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/Button";
import { AttachButton, DraftAttachmentList } from "@/features/composer/DraftAttachmentList";
import { RecipientFields } from "@/features/composer/RecipientFields";
import { useDraftAttachments } from "@/features/composer/useDraftAttachments";
import { BlockEditor, type BlockEditorHandle } from "@/features/editor/BlockEditor";
import { ListButtons } from "@/features/editor/ListButtons";
import { type Block, blocksToHtml, blocksToText, newBlock } from "@/features/editor/blocks";
import {
  forwardBody,
  forwardedText,
  forwardHtml,
  type ReplyMode,
  replyFields,
} from "@/features/mailbox/replies";
import { lastMessage } from "@/features/mailbox/selectors";
import { needsBodies } from "@/features/mailbox/threads";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { hasRecipients, recipientSummary, trimRecipients } from "@/lib/addresses";
import type { Thread } from "@/types/mail";
import { replyModes } from "./replyModes";

interface Props {
  thread: Thread;
  mode: ReplyMode;
  onClose: () => void;
}

export function ReplyBox({ thread, mode, onClose }: Props) {
  const { account, send } = useMailbox();
  const [fields, setFields] = useState(() => replyFields(thread, account, mode));
  const [editing, setEditing] = useState(() => mode === "forward" || !hasRecipients(fields));
  const [blocks, setBlocks] = useState<Block[]>(() => [newBlock()]);
  const forwarding = mode === "forward" ? lastMessage(thread) : null;
  const files = useDraftAttachments();
  const editor = useRef<BlockEditorHandle>(null);
  const note = blocksToText(blocks);
  const hasContent = note !== "" || files.attachments.length > 0;
  const canSend =
    hasRecipients(fields) && files.ready && (forwarding ? !needsBodies(thread) : hasContent);
  const { label, icon: Icon } = replyModes[mode];

  const submit = () => {
    if (!canSend) return;
    const noteHtml = blocksToHtml(blocks);
    send(
      {
        ...fields,
        ...trimRecipients(fields),
        body: forwarding ? forwardBody(note, forwarding, thread.subject) : note,
        html: forwarding ? forwardHtml(noteHtml, forwarding, thread.subject) : noteHtml,
        attachments: files.attachments,
      },
      thread.id,
    );
    onClose();
  };

  return (
    <div
      className="reply-box"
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
          <span>{recipientSummary(fields)}</span>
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
      {forwarding && (
        <pre className="reply-box__forwarded">{forwardedText(forwarding, thread.subject)}</pre>
      )}
      <DraftAttachmentList {...files} />
      <div className="reply-box__footer">
        <ListButtons editor={editor} />
        <AttachButton onFiles={files.add} />
        <div className="reply-box__spacer" />
        <Button onClick={onClose}>Discard</Button>
        <Button variant="primary" onClick={submit} disabled={!canSend}>
          Send <kbd>⌘↵</kbd>
        </Button>
      </div>
    </div>
  );
}
