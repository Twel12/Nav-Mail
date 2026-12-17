import { useEffect, useState } from "react";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Draft } from "@/types/mail";
import { createDraftSaver } from "./draftSaver";

export function useDraftAutosave(content: Draft | null, threadId?: string, savedId?: string) {
  const { saveDraft, deleteDraft, sync } = useMailbox();
  const [saver] = useState(() =>
    createDraftSaver(
      { save: (draft, id) => saveDraft(draft, threadId, id), remove: deleteDraft, changed: sync },
      savedId,
      content,
    ),
  );
  useEffect(() => saver.update(content), [saver, content]);
  useEffect(() => () => saver.close(), [saver]);
  return saver;
}
