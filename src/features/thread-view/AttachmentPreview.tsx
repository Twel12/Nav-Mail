import { Download, LoaderCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import { FileIcon } from "@/components/FileIcon";
import { IconButton } from "@/components/IconButton";
import { Modal } from "@/components/Modal";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { formatSize } from "@/lib/format";
import type { Attachment } from "@/types/mail";
import "./AttachmentPreview.css";

type Loading = { url?: string; downloaded: number; failed?: boolean };

interface Props {
  messageId: string;
  attachment: Attachment;
  onSave: () => void;
  onClose: () => void;
}

export function AttachmentPreview({ messageId, attachment, onSave, onClose }: Props) {
  const { readAttachment } = useMailbox();
  const [loading, setLoading] = useState<Loading>({ downloaded: 0 });
  const { filename, mimeType, size } = attachment;

  useEffect(() => {
    let live = true;
    let url: string | undefined;
    readAttachment(messageId, attachment, (downloaded) => {
      if (live) setLoading((current) => ({ ...current, downloaded }));
    }).then(
      (bytes) => {
        if (!live) return;
        url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
        setLoading({ url, downloaded: size });
      },
      () => live && setLoading((current) => ({ ...current, failed: true })),
    );
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [readAttachment, messageId, attachment, mimeType, size]);

  return (
    <Modal label={filename} className="attachment-preview" onClose={onClose}>
      <div
        className="attachment-preview__inner"
        onKeyDown={(e) => {
          if (e.key !== "Escape") e.stopPropagation();
        }}
      >
        <header className="attachment-preview__header">
          <FileIcon mimeType={mimeType} />
          <span className="attachment-preview__name">{filename}</span>
          <span className="attachment-preview__size">{formatSize(size)}</span>
          <IconButton icon={Download} label="Save to Downloads" onClick={onSave} />
          <IconButton icon={X} label="Close (Esc)" autoFocus onClick={onClose} />
        </header>
        <div className="attachment-preview__body">
          {loading.failed ? (
            <p className="attachment-preview__status">Couldn't open this file.</p>
          ) : !loading.url ? (
            <p className="attachment-preview__status">
              <LoaderCircle size={16} className="attachment__spinner" />
              {formatSize(loading.downloaded)} of {formatSize(size)}
            </p>
          ) : mimeType === "application/pdf" ? (
            <iframe className="attachment-preview__pdf" title={filename} src={loading.url} />
          ) : (
            <img className="attachment-preview__image" src={loading.url} alt={filename} />
          )}
        </div>
      </div>
    </Modal>
  );
}
