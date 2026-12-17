import { LoaderCircle, Paperclip, X } from "lucide-react";
import { useRef } from "react";
import { FileIcon } from "@/components/FileIcon";
import { IconButton } from "@/components/IconButton";
import { formatSize } from "@/lib/format";
import { ATTACHMENT_LIMIT, type DraftAttachments, totalSize } from "./useDraftAttachments";
import "@/components/Attachment.css";

export function AttachButton({ onFiles }: { onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <IconButton icon={Paperclip} label="Attach files" onClick={() => input.current?.click()} />
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </>
  );
}

export function DraftAttachmentList({ attachments, remove, reading }: DraftAttachments) {
  if (attachments.length === 0 && !reading) return null;
  const total = totalSize(attachments);
  return (
    <div className="attachments attachments--draft">
      {attachments.map((attachment, index) => (
        <div key={index} className="attachment attachment--draft">
          <FileIcon mimeType={attachment.mimeType} />
          <span className="attachment__name">{attachment.filename}</span>
          <span className="attachment__meta">{formatSize(attachment.size)}</span>
          <button
            type="button"
            className="attachment__remove"
            aria-label={`Remove ${attachment.filename}`}
            onClick={() => remove(index)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      {reading && (
        <div className="attachment attachment--draft">
          <LoaderCircle size={16} className="attachment__icon attachment__spinner" />
          <span className="attachment__meta">Adding…</span>
        </div>
      )}
      {total > ATTACHMENT_LIMIT && (
        <div className="attachments__error">
          {formatSize(total)} is over Gmail's {formatSize(ATTACHMENT_LIMIT)} limit
        </div>
      )}
    </div>
  );
}
