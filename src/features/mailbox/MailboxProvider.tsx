import { type ReactNode, useCallback, useEffect, useReducer, useState } from "react";
import { toCommandError } from "@/lib/errors";
import { keyedQueue } from "@/lib/keyedQueue";
import type { Label, Thread, ThreadChange } from "@/types/mail";
import type { MailBackend, SyncStatus } from "./backend";
import { type Mailbox, MailboxContext } from "./mailboxContext";
import { mailboxReducer } from "./mailboxReducer";
import { canReportSpam } from "./selectors";
import { changeBack } from "./threads";

interface Props {
  backend: MailBackend;
  onSignedOut: (reason?: string) => void;
  children: ReactNode;
}

export function MailboxProvider({ backend, onSignedOut, children }: Props) {
  const [{ threads }, dispatch] = useReducer(mailboxReducer, { threads: [], opened: [] });
  const [labels, setLabels] = useState<Label[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<SyncStatus>({ state: "idle" });
  const [blocked, setBlocked] = useState<string[]>([]);
  const [enqueue] = useState(keyedQueue);

  const refresh = useCallback(
    () =>
      Promise.all([backend.listThreads(), backend.listLabels()]).then(
        ([nextThreads, nextLabels]) => {
          dispatch({ type: "load", threads: nextThreads });
          setLabels(nextLabels);
          setLoaded(true);
        },
      ),
    [backend],
  );

  const showStatus = useCallback(
    (next: SyncStatus) => {
      if (next.state === "error" && (next.kind === "auth" || next.kind === "permission")) {
        onSignedOut(next.message);
      } else setStatus(next);
    },
    [onSignedOut],
  );

  const fail = useCallback(
    (error: unknown) => {
      showStatus({ state: "error", ...toCommandError(error) });
      refresh().catch(() => {});
    },
    [showStatus, refresh],
  );

  useEffect(() => {
    refresh().catch(fail);
    return backend.subscribe({
      onStatus: showStatus,
      onChanged: () => refresh().catch(fail),
    });
  }, [backend, refresh, showStatus, fail]);

  useEffect(() => {
    backend.listBlocked().then(setBlocked, (error) => {
      if (toCommandError(error).kind !== "permission") fail(error);
    });
  }, [backend, fail]);

  const modify = (id: string, change: ThreadChange) => {
    dispatch({ type: "patch", id, change });
    enqueue(id, () => backend.modifyThread(id, change)).catch(fail);
  };

  const setBlockedFlag = (email: string, flag: boolean) => {
    const address = email.toLowerCase();
    setBlocked((list) => [...list.filter((a) => a !== address), ...(flag ? [address] : [])]);
  };

  const upsert = useCallback(
    (request: Promise<Thread>) => {
      request.then((thread) => dispatch({ type: "upsert", thread })).catch(fail);
    },
    [fail],
  );

  const loadThread = useCallback((id: string) => upsert(backend.loadThread(id)), [backend, upsert]);

  const mailbox: Mailbox = {
    account: backend.account,
    views: backend.views,
    folders: backend.folders,
    labels,
    threads,
    loaded,
    status,
    archive: (id) => modify(id, { folder: "archive" }),
    trash: (id) => modify(id, { folder: "trash" }),
    reportSpam: (id) => modify(id, { folder: "spam" }),
    moveToInbox: (id) => modify(id, { folder: "inbox" }),
    setUnread: (id, unread) => modify(id, { unread }),
    setStarred: (id, starred) => modify(id, { starred }),
    blocked,
    block: (id, email) => {
      const thread = threads.find((t) => t.id === id)!;
      setBlockedFlag(email, true);
      const filter = enqueue("filters", () => backend.block(email));
      filter.catch((error) => {
        setBlockedFlag(email, false);
        fail(error);
      });
      if (!canReportSpam(thread)) return;
      const change: ThreadChange = { folder: "spam" };
      dispatch({ type: "patch", id, change });
      enqueue(id, () =>
        filter.then(
          () => backend.modifyThread(id, change),
          () => {},
        ),
      ).catch(fail);
    },
    unblock: (email) => {
      setBlockedFlag(email, false);
      enqueue("filters", () => backend.unblock(email)).catch((error) => {
        setBlockedFlag(email, true);
        fail(error);
      });
    },
    restore: (states) => {
      for (const state of states) {
        const change = changeBack(
          threads.find((t) => t.id === state.id)!,
          state,
        );
        if (change) modify(state.id, change);
      }
    },
    send: (draft, threadId, draftId) => upsert(backend.send(draft, threadId, draftId)),
    saveDraft: (draft, threadId, draftId) =>
      backend.saveDraft(draft, threadId, draftId).catch((error) => {
        fail(error);
        return undefined;
      }),
    deleteDraft: (id) => backend.deleteDraft(id).catch(fail),
    openDraft: (messageId) =>
      backend.openDraft(messageId).catch((error) => {
        fail(error);
        return undefined;
      }),
    loadThread,
    saveAttachment: backend.saveAttachment,
    sync: () => backend.sync().catch(fail),
    signOut:
      backend.signOut &&
      (() => {
        backend.signOut!().then(() => onSignedOut(), fail);
      }),
  };

  return <MailboxContext.Provider value={mailbox}>{children}</MailboxContext.Provider>;
}
