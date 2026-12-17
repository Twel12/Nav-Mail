import { Pencil } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/Button";
import { RecipientFields } from "@/features/composer/RecipientFields";
import { BlockEditor } from "@/features/editor/BlockEditor";
import { type Block, blocksToText, newBlock } from "@/features/editor/blocks";
import {
  forwardBody,
  forwardedText,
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
  const note = blocksToText(blocks);
  const canSend = hasRecipients(fields) && (forwarding ? !needsBodies(thread) : note !== "");
  const { label, icon: Icon } = replyModes[mode];

  const submit = () => {
    if (!canSend) return;
    const body = forwarding ? forwardBody(note, forwarding, thread.subject) : note;
    send({ ...fields, ...trimRecipients(fields), body }, thread.id);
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
      <div className="reply-box__footer">
        <Button onClick={onClose}>Discard</Button>
        <Button variant="primary" onClick={submit} disabled={!canSend}>
          Send <kbd>⌘↵</kbd>
        </Button>
      </div>
    </div>
  );
}
