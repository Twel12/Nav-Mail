import { CalendarClock, Trash2, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { Modal } from "@/components/Modal";
import { BlockEditor, type BlockEditorHandle } from "@/features/editor/BlockEditor";
import { ListButtons } from "@/features/editor/ListButtons";
import { type Block, blocksToHtml, blocksToText, textToBlocks } from "@/features/editor/blocks";
import { LaterPicker } from "@/features/later/LaterPicker";
import { savedFields } from "@/features/mailbox/replies";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { hasRecipients, trimRecipients } from "@/lib/addresses";
import { cx } from "@/lib/cx";
import { keyLabel } from "@/lib/keys";
import type { Draft, Recipients, ResumableDraft } from "@/types/mail";
import "./Composer.css";
import { AttachButton, DraftAttachmentList } from "./DraftAttachmentList";
import { RecipientFields } from "./RecipientFields";
import { SignaturePreview } from "./SignaturePreview";
import { useDraftAttachments } from "./useDraftAttachments";
import { useDraftAutosave } from "./useDraftAutosave";
import { useFileDrop } from "./useFileDrop";

const emptyFields = { to: "", cc: "", bcc: "", subject: "" };

interface Props {
  saved?: ResumableDraft;
  from?: string;
  onClose: () => void;
}

export function Composer({ saved, from: savedFrom, onClose }: Props) {
  const { accounts, send, sendLater } = useMailbox();
  const [picking, setPicking] = useState(false);
  const [from, setFrom] = useState(savedFrom ?? accounts[0].id);
  const [{ subject: savedSubject, ...savedRecipients }] = useState(() =>
    saved ? savedFields(saved) : emptyFields,
  );
  const [recipients, setRecipients] = useState<Recipients>(savedRecipients);
  const [subject, setSubject] = useState(savedSubject);
  const [blocks, setBlocks] = useState<Block[]>(() => textToBlocks(saved?.text ?? ""));
  const files = useDraftAttachments(saved?.attachments);
  const drop = useFileDrop(files.add);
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
  const draft = useDraftAutosave(content, from, undefined, saved?.id);

  const submit = () => {
    if (!canSend || !content) return;
    draft.take().then((draftId) => send(from, content, undefined, draftId));
    onClose();
  };

  const schedule = (sendAt: number) => {
    if (!canSend || !content) return;
    draft.take().then((draftId) => sendLater(from, content, undefined, draftId, sendAt));
    onClose();
  };

  const changeFrom = (account: string) => {
    draft.discard();
    setFrom(account);
  };

  const discard = () => {
    draft.discard();
    onClose();
  };

  return (
    <Modal label="New message" className="composer" fullscreenOnMobile onClose={onClose}>
      <div
        className={cx("composer__inner", drop.over && "dropping-files")}
        {...drop.props}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
        }}
      >
        <header className="composer__header">
          <span>New message</span>
          <IconButton icon={X} label="Close (Esc)" onClick={onClose} />
        </header>

        <div className="composer__body">
          {accounts.length > 1 && (
            <div className="recipients__field composer__from">
              <label htmlFor="composer-from">From</label>
              <select id="composer-from" value={from} onChange={(e) => changeFrom(e.target.value)}>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name ? `${account.name} <${account.email}>` : account.email}
                  </option>
                ))}
              </select>
            </div>
          )}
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
          <SignaturePreview account={from} />
          <DraftAttachmentList {...files} />
        </div>

        <footer className="composer__footer">
          <div className="composer__tools">
            <IconButton icon={Trash2} label="Discard" onClick={discard} />
            <ListButtons editor={editor} />
            <AttachButton onFiles={files.add} />
          </div>
          <div className="composer__send">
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
        </footer>
        {picking && (
          <LaterPicker
            title="Send later…"
            action="Schedule"
            onPick={schedule}
            onClose={() => setPicking(false)}
          />
        )}
      </div>
    </Modal>
  );
}
