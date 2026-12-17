import { Trash2, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { Modal } from "@/components/Modal";
import { BlockEditor, type BlockEditorHandle } from "@/features/editor/BlockEditor";
import { ListButtons } from "@/features/editor/ListButtons";
import { type Block, blocksToHtml, blocksToText, textToBlocks } from "@/features/editor/blocks";
import { savedFields } from "@/features/mailbox/replies";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { hasRecipients, trimRecipients } from "@/lib/addresses";
import type { Draft, Recipients, SavedDraft } from "@/types/mail";
import "./Composer.css";
import { AttachButton, DraftAttachmentList } from "./DraftAttachmentList";
import { RecipientFields } from "./RecipientFields";
import { useDraftAttachments } from "./useDraftAttachments";
import { useDraftAutosave } from "./useDraftAutosave";

const emptyFields = { to: "", cc: "", bcc: "", subject: "" };

interface Props {
  saved?: SavedDraft;
  onClose: () => void;
}

export function Composer({ saved, onClose }: Props) {
  const { send } = useMailbox();
  const [{ subject: savedSubject, ...savedRecipients }] = useState(() =>
    saved ? savedFields(saved) : emptyFields,
  );
  const [recipients, setRecipients] = useState<Recipients>(savedRecipients);
  const [subject, setSubject] = useState(savedSubject);
  const [blocks, setBlocks] = useState<Block[]>(() => textToBlocks(saved?.text ?? ""));
  const files = useDraftAttachments(saved?.attachments);
  const editor = useRef<BlockEditorHandle>(null);
  const canSend = hasRecipients(recipients) && files.ready;

  const content = useMemo((): Draft | null => {
    const draft = {
      ...trimRecipients(recipients),
      subject: subject.trim(),
      body: blocksToText(blocks),
      html: blocksToHtml(blocks),
      attachments: files.attachments,
    };
    const blank =
      !hasRecipients(draft) && !draft.subject && !draft.body && !draft.attachments.length;
    return blank ? null : draft;
  }, [recipients, subject, blocks, files.attachments]);
  const draft = useDraftAutosave(content, undefined, saved?.id);

  const submit = () => {
    if (!canSend || !content) return;
    draft.take().then((draftId) => send(content, undefined, draftId));
    onClose();
  };

  const discard = () => {
    draft.discard();
    onClose();
  };

  return (
    <Modal label="New message" className="composer" fullscreenOnMobile onClose={onClose}>
      <div
        className="composer__inner"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
        }}
      >
        <header className="composer__header">
          <span>New message</span>
          <IconButton icon={X} label="Close (Esc)" onClick={onClose} />
        </header>

        <div className="composer__body">
          <RecipientFields value={recipients} onChange={setRecipients} autoFocus />
          <input
            className="composer__subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            aria-label="Subject"
          />
          <BlockEditor
            ref={editor}
            blocks={blocks}
            onChange={setBlocks}
            placeholder="Write, or press '/' for commands…"
          />
          <DraftAttachmentList {...files} />
        </div>

        <footer className="composer__footer">
          <div className="composer__tools">
            <IconButton icon={Trash2} label="Discard" onClick={discard} />
            <ListButtons editor={editor} />
            <AttachButton onFiles={files.add} />
          </div>
          <Button variant="primary" onClick={submit} disabled={!canSend}>
            Send <kbd>⌘↵</kbd>
          </Button>
        </footer>
      </div>
    </Modal>
  );
}
