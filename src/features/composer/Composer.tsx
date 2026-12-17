import { Trash2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { Modal } from "@/components/Modal";
import { BlockEditor } from "@/features/editor/BlockEditor";
import { type Block, blocksToHtml, blocksToText, newBlock } from "@/features/editor/blocks";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { hasRecipients, trimRecipients } from "@/lib/addresses";
import type { Recipients } from "@/types/mail";
import "./Composer.css";
import { AttachButton, DraftAttachmentList } from "./DraftAttachmentList";
import { RecipientFields } from "./RecipientFields";
import { useDraftAttachments } from "./useDraftAttachments";

export function Composer({ onClose }: { onClose: () => void }) {
  const { send } = useMailbox();
  const [recipients, setRecipients] = useState<Recipients>({ to: "", cc: "", bcc: "" });
  const [subject, setSubject] = useState("");
  const [blocks, setBlocks] = useState<Block[]>(() => [newBlock()]);
  const files = useDraftAttachments();
  const canSend = hasRecipients(recipients) && files.ready;

  const submit = () => {
    if (!canSend) return;
    send({
      ...trimRecipients(recipients),
      subject: subject.trim(),
      body: blocksToText(blocks),
      html: blocksToHtml(blocks),
      attachments: files.attachments,
    });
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
            blocks={blocks}
            onChange={setBlocks}
            placeholder="Write, or press '/' for commands…"
          />
          <DraftAttachmentList {...files} />
        </div>

        <footer className="composer__footer">
          <div className="composer__tools">
            <IconButton icon={Trash2} label="Discard" onClick={onClose} />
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
