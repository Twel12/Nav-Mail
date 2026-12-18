import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { FileIcon } from "@/components/FileIcon";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { canPreview } from "@/lib/files";
import { formatSize } from "@/lib/format";
import type { Attachment } from "@/types/mail";
import { AttachmentPreview } from "./AttachmentPreview";
import "@/components/Attachment.css";

type SaveState = { kind: "idle" } | { kind: "saving"; downloaded: number } | { kind: "failed" };

function AttachmentChip({ messageId, attachment }: { messageId: string; attachment: Attachment }) {
  const { saveAttachment } = useMailbox();
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const [previewing, setPreviewing] = useState(false);
  const size = formatSize(attachment.size);
  const previewable = canPreview(attachment.mimeType);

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
    <>
      <button
        type="button"
        className="attachment"
        title={
          previewable ? `Open ${attachment.filename}` : `Save ${attachment.filename} to Downloads`
        }
        disabled={state.kind === "saving"}
        onClick={previewable ? () => setPreviewing(true) : save}
      >
        {state.kind === "saving" ? (
          <LoaderCircle size={16} className="attachment__icon attachment__spinner" />
        ) : (
          <FileIcon mimeType={attachment.mimeType} />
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
      {previewing && (
        <AttachmentPreview
          messageId={messageId}
          attachment={attachment}
          onSave={() => {
            setPreviewing(false);
            save();
          }}
          onClose={() => setPreviewing(false)}
        />
      )}
    </>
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
