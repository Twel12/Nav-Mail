import { type ReactNode, useCallback, useEffect, useReducer, useState } from "react";
import { toCommandError } from "@/lib/errors";
import type { Label, Thread, ThreadChange } from "@/types/mail";
import type { MailBackend, SyncStatus } from "./backend";
import { type Mailbox, MailboxContext } from "./mailboxContext";
import { mailboxReducer } from "./mailboxReducer";
import { canReportSpam } from "./selectors";

interface Props {
  backend: MailBackend;
  onSignedOut: (reason?: string) => void;
  children: ReactNode;
}

export function MailboxProvider({ backend, onSignedOut, children }: Props) {
  const [threads, dispatch] = useReducer(mailboxReducer, []);
  const [labels, setLabels] = useState<Label[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<SyncStatus>({ state: "idle" });
  const [blocked, setBlocked] = useState<string[]>([]);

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
    backend.modifyThread(id, change).catch(fail);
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
    toggleStar: (id) => modify(id, { starred: !threads.find((t) => t.id === id)?.starred }),
    blocked,
    block: (id, email) => {
      const thread = threads.find((t) => t.id === id)!;
      backend.block(email).then(() => {
        setBlocked((list) => [...list, email.toLowerCase()]);
        if (canReportSpam(thread)) modify(id, { folder: "spam" });
      }, fail);
    },
    unblock: (email) => {
      backend.unblock(email).then(() => {
        setBlocked((list) => list.filter((address) => address !== email.toLowerCase()));
      }, fail);
    },
    send: (draft, threadId) => upsert(backend.send(draft, threadId)),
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
