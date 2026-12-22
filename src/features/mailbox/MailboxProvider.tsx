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
import { openExternal } from "@/lib/openExternal";
import { keyedQueue } from "@/lib/keyedQueue";
import type { BlockedSender, Label, ScheduledMessage, Thread, ThreadChange } from "@/types/mail";
import type { MailBackend } from "./backend";
import {
  type Mailbox,
  MailboxContext,
  type ScheduledNotice,
  type ThreadOperations,
  ThreadOperationsContext,
  type Unsent,
} from "./mailboxContext";
import { type MailboxAction, mailboxReducer } from "./mailboxReducer";
import { canReportSpam, unreadCount } from "./selectors";
import { scheduledThread } from "./scheduled";
import { setGmailSignature, signatureFor, signed, unsigned } from "./signatures";
import { changeBack, sentBy, withCategory } from "./threads";
import { createStatusStore, SyncStatusContext } from "./syncStatus";
import { undoSendSeconds } from "./undoSend";

const unlessSame =
  <T,>(next: T) =>
  (current: T) =>
    JSON.stringify(current) === JSON.stringify(next) ? current : next;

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
  const [muted, setMuted] = useState<Set<string>>(new Set());
  const [scheduled, setScheduled] = useState<ScheduledMessage[]>([]);
  const [scheduledNotice, setScheduledNotice] = useState<ScheduledNotice | null>(null);
  const [notSent, setNotSent] = useState<Unsent | null>(null);
  const [labels, setLabels] = useState<Label[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [statusStore] = useState(createStatusStore);
  const [blocked, setBlocked] = useState<BlockedSender[]>([]);
  const [{ enqueue, settled }] = useState(keyedQueue);
  const [unsent, setUnsent] = useState<Unsent | null>(null);
  const pending = useRef<{ message: Unsent; timer: ReturnType<typeof setTimeout> } | null>(null);

  const reload = useCallback(
    (threads: () => Promise<MailboxAction>) =>
      settled(() =>
        Promise.all([
          threads(),
          backend.listLabels(),
          backend.listSnoozes(),
          backend.listScheduled(),
          backend.listMuted(),
        ]),
      ).then(([action, nextLabels, nextSnoozes, nextScheduled, nextMuted]) => {
        dispatch(action);
        setLabels(unlessSame(nextLabels));
        setSnoozes(unlessSame(Object.fromEntries(nextSnoozes.map((s) => [s.threadId, s.until]))));
        setScheduled(unlessSame(nextScheduled));
        setMuted((current) =>
          current.size === nextMuted.length && nextMuted.every((id) => current.has(id))
            ? current
            : new Set(nextMuted),
        );
        setLoaded(true);
      }),
    [backend, settled],
  );

  const refresh = useCallback(
    () => reload(() => backend.listThreads().then((threads) => ({ type: "load", threads }))),
    [backend, reload],
  );

  const refreshThreads = useCallback(
    (ids: string[]) =>
      reload(() =>
        backend.listThreadsById(ids).then((threads) => ({ type: "replace", ids, threads })),
      ),
    [backend, reload],
  );

  const fail = useCallback(
    (error: unknown) => {
      statusStore.set({ state: "error", ...toCommandError(error) });
      refresh().catch(() => {});
    },
    [refresh, statusStore],
  );

  useEffect(() => {
    refresh().catch(fail);
    return backend.subscribe({
      onStatus: statusStore.set,
      onChanged: (ids) => (ids ? refreshThreads(ids) : refresh()).catch(fail),
    });
  }, [backend, refresh, refreshThreads, fail, statusStore]);

  useEffect(() => {
    for (const account of backend.accounts) {
      if (account.kind.type !== "gmail") continue;
      backend.gmailSignature(account.id).then(
        (signature) => setGmailSignature(account.id, signature),
        () => {},
      );
    }
  }, [backend]);

  useEffect(() => {
    backend.listBlocked().then(setBlocked, (error) => {
      if (toCommandError(error).kind !== "permission") fail(error);
    });
  }, [backend, fail]);

  const threads = useMemo(
    () => [
      ...loadedThreads.map((thread) =>
        thread.id in snoozes || muted.has(thread.id)
          ? { ...thread, snoozedUntil: snoozes[thread.id], muted: muted.has(thread.id) }
          : thread,
      ),
      ...scheduled.map((item) => {
        const { name, email } = backend.accounts.find((a) => a.id === item.account)!;
        return scheduledThread(item, { name, email });
      }),
    ],
    [loadedThreads, snoozes, muted, scheduled, backend.accounts],
  );

  const inbox = backend.views.find((view) => view.id === "inbox")!;
  const inboxUnread = unreadCount(threads, inbox);
  useEffect(() => backend.showUnread(inboxUnread), [backend, inboxUnread]);

  const setSnooze = useCallback(
    (id: string, until?: number) =>
      setSnoozes((current) => {
        const next = { ...current };
        if (until) next[id] = until;
        else delete next[id];
        return next;
      }),
    [],
  );

  const setMutedFlag = useCallback(
    (id: string, flag: boolean) =>
      setMuted((current) => {
        const next = new Set(current);
        if (flag) next.add(id);
        else next.delete(id);
        return next;
      }),
    [],
  );

  const modify = useCallback(
    (id: string, change: ThreadChange) => {
      if (change.folder) setSnooze(id);
      if (change.folder === "inbox") setMutedFlag(id, false);
      dispatch({ type: "patch", id, change });
      enqueue(id, () => backend.modifyThread(id, change)).catch(fail);
    },
    [backend, enqueue, fail, setSnooze, setMutedFlag],
  );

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

  const keepUnsent = (message: Unsent, error: unknown) => {
    fail(error);
    const { from, draft, threadId, draftId } = message;
    backend
      .saveDraft(from, draft, threadId, draftId)
      .catch(() => draftId)
      .then((id) => {
        setNotSent({ ...message, key: Date.now(), draftId: id });
        return refresh();
      })
      .catch(fail);
  };

  const schedule = (message: Unsent, sendAt: number, offline: boolean) => {
    const { from, draft, threadId, draftId } = message;
    backend.schedule(from, signed(draft, signatureFor(from)), threadId, sendAt).then(
      (item) => {
        setScheduledNotice({ key: Date.now(), id: item.id, sendAt, offline });
        (draftId ? backend.deleteDraft(draftId) : Promise.resolve()).then(refresh).catch(fail);
      },
      (error) => keepUnsent(message, error),
    );
  };

  const sendNow = (message: Unsent) => {
    if (!navigator.onLine) return schedule(message, Date.now(), true);
    backend
      .send(
        message.from,
        signed(message.draft, signatureFor(message.from)),
        message.threadId,
        message.draftId,
      )
      .then(
        (thread) => {
          if (thread) dispatch({ type: "upsert", thread });
        },
        (error) =>
          navigator.onLine ? keepUnsent(message, error) : schedule(message, Date.now(), true),
      );
  };

  useEffect(() => {
    const sendQueued = () => backend.sendQueued().catch(fail);
    window.addEventListener("online", sendQueued);
    return () => window.removeEventListener("online", sendQueued);
  }, [backend, fail]);

  const dismissScheduled = useCallback(() => setScheduledNotice(null), []);
  const dismissNotSent = useCallback(() => setNotSent(null), []);

  const editScheduled = useCallback(
    (id: string) =>
      backend.cancelScheduled(id).then(
        (item): Unsent => {
          setScheduled((list) => list.filter((s) => s.id !== id));
          return {
            key: Date.now(),
            from: item.account,
            draft: unsigned(item.draft, signatureFor(item.account)),
            threadId: item.threadId,
          };
        },
        (error) => {
          fail(error);
          return undefined;
        },
      ),
    [backend, fail],
  );

  const operations = useMemo<ThreadOperations>(
    () => ({
      archive: (id) => modify(id, { folder: "archive" }),
      trash: (id) => modify(id, { folder: "trash" }),
      reportSpam: (id) => modify(id, { folder: "spam" }),
      moveToInbox: (id) => modify(id, { folder: "inbox" }),
      setUnread: (id, unread) => modify(id, { unread }),
      setStarred: (id, starred) => modify(id, { starred }),
      unschedule: (id) => {
        editScheduled(id)
          .then(
            (message) =>
              message && backend.saveDraft(message.from, message.draft, message.threadId),
          )
          .then(refresh)
          .catch(fail);
      },
    }),
    [backend, modify, editScheduled, refresh, fail],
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
    categories: backend.categories,
    labels,
    threads,
    loaded,
    ...operations,
    snooze: (id, until) => {
      setSnooze(id, until);
      dispatch({ type: "patch", id, change: { folder: "archive" } });
      enqueue(id, () => backend.snooze(id, until)).catch(fail);
    },
    mute: (id, flag) => {
      setMutedFlag(id, flag);
      enqueue(id, () => backend.mute(id, flag)).catch(fail);
      if (flag && threads.find((t) => t.id === id)?.folder === "inbox") {
        modify(id, { folder: "archive" });
      }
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
    unsubscribe: (id) => {
      backend
        .unsubscribe(id)
        .then(({ open }) => open && openExternal(open))
        .catch(fail);
    },
    categorize: (account, email, category) => {
      const filed = loadedThreads
        .filter((t) => t.account === account && sentBy(t, email))
        .map((t) => withCategory(t, category, backend.categories));
      dispatch({ type: "merge", threads: filed });
      enqueue("categories", () => backend.categorize(account, email, category.id))
        .then(refresh)
        .catch(fail);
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
    respondToInvite: (from, draft) =>
      backend.send(from, draft).then(
        (thread) => {
          if (thread) dispatch({ type: "upsert", thread });
        },
        (error) => {
          fail(error);
          throw error;
        },
      ),
    sendLater: (from, draft, threadId, draftId, sendAt) =>
      schedule({ key: Date.now(), from, draft, threadId, draftId }, sendAt, false),
    scheduledNotice,
    dismissScheduled,
    notSent,
    dismissNotSent,
    editScheduled,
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
    readAttachment: backend.readAttachment,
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

  return (
    <MailboxContext.Provider value={mailbox}>
      <ThreadOperationsContext.Provider value={operations}>
        <SyncStatusContext.Provider value={statusStore}>{children}</SyncStatusContext.Provider>
      </ThreadOperationsContext.Provider>
    </MailboxContext.Provider>
  );
}
