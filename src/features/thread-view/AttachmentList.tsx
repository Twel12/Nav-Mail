import { File as FileIcon, FileArchive, FileImage, FileText, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { formatSize } from "@/lib/format";
import type { Attachment } from "@/types/mail";

type SaveState = { kind: "idle" } | { kind: "saving"; downloaded: number } | { kind: "failed" };

function iconFor(mimeType: string) {
  const props = { size: 16, className: "attachment__icon" };
  if (mimeType.startsWith("image/")) return <FileImage {...props} />;
  if (mimeType === "application/pdf" || mimeType.startsWith("text/"))
    return <FileText {...props} />;
  if (/zip|compressed|tar|rar|7z/.test(mimeType)) return <FileArchive {...props} />;
  return <FileIcon {...props} />;
}

function AttachmentChip({ messageId, attachment }: { messageId: string; attachment: Attachment }) {
  const { saveAttachment } = useMailbox();
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const size = formatSize(attachment.size);

  const save = () => {
    setState({ kind: "saving", downloaded: 0 });
    saveAttachment(messageId, attachment, (downloaded) =>
      setState((current) => (current.kind === "saving" ? { kind: "saving", downloaded } : current)),
    ).then(
      () => setState({ kind: "idle" }),
      () => setState({ kind: "failed" }),
    );
  };

  return (
    <button
      type="button"
      className="attachment"
      title={`Save ${attachment.filename} to Downloads`}
      disabled={state.kind === "saving"}
      onClick={save}
    >
      {state.kind === "saving" ? (
        <LoaderCircle size={16} className="attachment__icon attachment__spinner" />
      ) : (
        iconFor(attachment.mimeType)
      )}
      <span className="attachment__name">{attachment.filename}</span>
      <span className="attachment__meta">
        {state.kind === "saving" && `${formatSize(state.downloaded)} of ${size}`}
        {state.kind === "failed" && "Couldn't save"}
        {state.kind === "idle" && size}
      </span>
      {state.kind === "saving" && (
        <span
          className="attachment__progress"
          style={{ width: `${(100 * state.downloaded) / Math.max(1, attachment.size)}%` }}
        />
      )}
    </button>
  );
}

export function AttachmentList({
  messageId,
  attachments,
}: {
  messageId: string;
  attachments: Attachment[];
}) {
  return (
    <div className="attachments">
      {attachments.map((attachment) => (
        <AttachmentChip key={attachment.id} messageId={messageId} attachment={attachment} />
      ))}
    </div>
  );
}
