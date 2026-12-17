import { useState } from "react";
import { readAsBase64 } from "@/lib/files";
import type { OutgoingAttachment } from "@/types/mail";

export const ATTACHMENT_LIMIT = 25 * 1024 * 1024;

export function totalSize(attachments: OutgoingAttachment[]) {
  return attachments.reduce((total, attachment) => total + attachment.size, 0);
}

async function toAttachment(file: File): Promise<OutgoingAttachment> {
  return {
    filename: file.name,
    mimeType: file.type || "application/octet-stream",
    size: file.size,
    data: await readAsBase64(file),
  };
}

export function useDraftAttachments(initial: OutgoingAttachment[] = []) {
  const [attachments, setAttachments] = useState(initial);
  const [reading, setReading] = useState(0);

  const add = (files: File[]) => {
    setReading((count) => count + files.length);
    Promise.all(files.map(toAttachment))
      .then((read) => setAttachments((current) => [...current, ...read]))
      .finally(() => setReading((count) => count - files.length));
  };

  const remove = (index: number) =>
    setAttachments((current) => current.filter((_, i) => i !== index));

  const tooLarge = totalSize(attachments) > ATTACHMENT_LIMIT;

  return { attachments, add, remove, reading: reading > 0, ready: reading === 0 && !tooLarge };
}

export type DraftAttachments = ReturnType<typeof useDraftAttachments>;
