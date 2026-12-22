import { useEffect, useState } from "react";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Draft } from "@/types/mail";
import { createDraftSaver } from "./draftSaver";

export function useDraftAutosave(
  content: Draft | null,
  account: string,
  threadId?: string,
  savedId?: string,
) {
  const { saveDraft, deleteDraft, sync } = useMailbox();
  const create = (owner: string, id?: string, saved: Draft | null = null) =>
    createDraftSaver(
      {
        save: (draft, draftId) => saveDraft(owner, draft, threadId, draftId),
        remove: deleteDraft,
        changed: sync,
      },
      id,
      saved,
    );
  const [current, setCurrent] = useState(() => ({
    account,
    saver: create(account, savedId, savedId ? content : null),
  }));
  if (current.account !== account) setCurrent({ account, saver: create(account) });
  const { saver } = current;
  useEffect(() => saver.update(content), [saver, content]);
  useEffect(() => () => saver.close(), [saver]);
  return saver;
}
