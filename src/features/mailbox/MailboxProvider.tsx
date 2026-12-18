import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { toCommandError } from "@/lib/errors";
import { keyedQueue } from "@/lib/keyedQueue";
import type { BlockedSender, Label, Thread, ThreadChange } from "@/types/mail";
import type { MailBackend, SyncStatus } from "./backend";
import { type Mailbox, MailboxContext, type Unsent } from "./mailboxContext";
import { mailboxReducer } from "./mailboxReducer";
import { canReportSpam } from "./selectors";
import { signatureFor, signed } from "./signatures";
import { changeBack } from "./threads";
import { undoSendSeconds } from "./undoSend";

interface Props {
  backend: MailBackend;
  onAccountsChanged: () => void;
  children: ReactNode;
}

export function MailboxProvider({ backend, onAccountsChanged, children }: Props) {
  const [{ threads: loadedThreads }, dispatch] = useReducer(mailboxReducer, {
    threads: [],
    opened: [],
  });
  const [snoozes, setSnoozes] = useState<Record<string, number>>({});
  const [labels, setLabels] = useState<Label[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<SyncStatus>({ state: "idle" });
  const [blocked, setBlocked] = useState<BlockedSender[]>([]);
  const [enqueue] = useState(keyedQueue);
  const [unsent, setUnsent] = useState<Unsent | null>(null);
  const pending = useRef<{ message: Unsent; timer: ReturnType<typeof setTimeout> } | null>(null);

  const refresh = useCallback(
    () =>
      Promise.all([backend.listThreads(), backend.listLabels(), backend.listSnoozes()]).then(
        ([nextThreads, nextLabels, nextSnoozes]) => {
          dispatch({ type: "load", threads: nextThreads });
          setLabels(nextLabels);
          setSnoozes(Object.fromEntries(nextSnoozes.map((s) => [s.threadId, s.until])));
          setLoaded(true);
        },
      ),
    [backend],
  );

  const fail = useCallback(
    (error: unknown) => {
      setStatus({ state: "error", ...toCommandError(error) });
      refresh().catch(() => {});
    },
    [refresh],
  );

  useEffect(() => {
    refresh().catch(fail);
    return backend.subscribe({
      onStatus: setStatus,
      onChanged: () => refresh().catch(fail),
    });
  }, [backend, refresh, fail]);

  useEffect(() => {
    backend.listBlocked().then(setBlocked, (error) => {
      if (toCommandError(error).kind !== "permission") fail(error);
    });
  }, [backend, fail]);

  const threads = useMemo(
    () =>
      loadedThreads.map((thread) =>
        thread.id in snoozes ? { ...thread, snoozedUntil: snoozes[thread.id] } : thread,
      ),
    [loadedThreads, snoozes],
  );

  const setSnooze = (id: string, until?: number) =>
    setSnoozes((current) => {
      const next = { ...current };
      if (until) next[id] = until;
      else delete next[id];
      return next;
    });

  const modify = (id: string, change: ThreadChange) => {
    if (change.folder) setSnooze(id);
    dispatch({ type: "patch", id, change });
    enqueue(id, () => backend.modifyThread(id, change)).catch(fail);
  };

  const setBlockedFlag = (account: string, email: string, flag: boolean) => {
    const sender = { account, email: email.toLowerCase() };
    setBlocked((list) => [
      ...list.filter((b) => b.account !== account || b.email !== sender.email),
      ...(flag ? [sender] : []),
    ]);
  };

  const addBlock = (account: string, email: string) => {
    setBlockedFlag(account, email, true);
    const filter = enqueue("filters", () => backend.block(account, email));
    filter.catch((error) => {
      setBlockedFlag(account, email, false);
      fail(error);
    });
    return filter;
  };

  const upsert = useCallback(
    (request: Promise<Thread>) => {
      request.then((thread) => dispatch({ type: "upsert", thread })).catch(fail);
    },
    [fail],
  );

  const loadThread = useCallback((id: string) => upsert(backend.loadThread(id)), [backend, upsert]);

  const search = useCallback(
    (query: string) =>
      backend.search(query).then(
        (found) => {
          dispatch({ type: "merge", threads: found });
          return found.map((thread) => thread.id);
        },
        (error) => {
          fail(error);
          return [];
        },
      ),
    [backend, fail],
  );

  const sendNow = (message: Unsent) =>
    upsert(
      backend.send(
        message.from,
        signed(message.draft, signatureFor(message.from)),
        message.threadId,
        message.draftId,
      ),
    );

  const sendPending = () => {
    const held = pending.current;
    if (!held) return;
    clearTimeout(held.timer);
    pending.current = null;
    setUnsent(null);
    sendNow(held.message);
  };

  const mailbox: Mailbox = {
    accounts: backend.accounts,
    signedOut: backend.signedOut,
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
    snooze: (id, until) => {
      setSnooze(id, until);
      dispatch({ type: "patch", id, change: { folder: "archive" } });
      enqueue(id, () => backend.snooze(id, until)).catch(fail);
    },
    blocked,
    block: (id, email) => {
      const thread = threads.find((t) => t.id === id)!;
      const filter = addBlock(thread.account, email);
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
    blockAddress: (account, email) => {
      addBlock(account, email);
    },
    unblock: (account, email) => {
      setBlockedFlag(account, email, false);
      enqueue("filters", () => backend.unblock(account, email)).catch((error) => {
        setBlockedFlag(account, email, true);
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
    send: (from, draft, threadId, draftId) => {
      const message = { key: Date.now(), from, draft, threadId, draftId };
      sendPending();
      const seconds = undoSendSeconds();
      if (!seconds) return sendNow(message);
      pending.current = { message, timer: setTimeout(sendPending, seconds * 1000) };
      setUnsent(message);
    },
    unsent,
    undoSend: () => {
      const held = pending.current;
      if (!held) return undefined;
      clearTimeout(held.timer);
      pending.current = null;
      setUnsent(null);
      return held.message;
    },
    saveDraft: (from, draft, threadId, draftId) =>
      backend.saveDraft(from, draft, threadId, draftId).catch((error) => {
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
    search,
    saveAttachment: backend.saveAttachment,
    gmailSignature: backend.gmailSignature,
    sync: () => backend.sync().catch(fail),
    addAccount: backend.addAccount && (() => backend.addAccount!().then(onAccountsChanged, fail)),
    addImapAccount:
      backend.addImapAccount && ((login) => backend.addImapAccount!(login).then(onAccountsChanged)),
    removeAccount:
      backend.removeAccount &&
      ((account) => {
        backend.removeAccount!(account).then(onAccountsChanged, fail);
      }),
  };

  return <MailboxContext.Provider value={mailbox}>{children}</MailboxContext.Provider>;
}
