import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { MailBackend, SyncStatus } from "@/features/mailbox/backend";
import type { CommandError } from "@/lib/errors";
import type { Account, Label, Reminder, SavedDraft, Signature, Snooze } from "@/types/mail";
import { gmailCategories, gmailFolders, gmailViews } from "@/features/gmail/gmailViews";
import {
  type StoredScheduled,
  splitId,
  type StoredThread,
  tagId,
  tagReminder,
  tagScheduled,
  tagThread,
} from "./ids";
import {
  accountDetails,
  accountSetup,
  removeAccount,
  type Session,
  updateAccount,
} from "./session";

const SEARCH_LIMIT = 25;

interface SyncFinished {
  account: string;
  changes: { kind: "nothing" } | { kind: "threads"; ids: string[] } | { kind: "all" };
}

interface SyncFailed {
  account: string;
  error: CommandError;
}

export function createDesktopBackend({ accounts, signedOut, configured }: Session): MailBackend {
  const perAccount = <T>(load: (account: Account) => Promise<T[]>) =>
    Promise.all(accounts.map(load)).then((lists) => lists.flat());
  const accountWith = (id: string) => accounts.find((account) => account.id === id);

  return {
    accounts,
    signedOut,
    views: gmailViews,
    folders: gmailFolders,
    categories: gmailCategories,
    listLabels: () =>
      perAccount(({ id }) =>
        invoke<Omit<Label, "account">[]>("list_labels", { account: id }).then((labels) =>
          labels.map((label) => ({ ...label, account: id })),
        ),
      ),
    listThreads: () =>
      perAccount(({ id }) =>
        invoke<StoredThread[]>("list_threads", { account: id }).then((threads) =>
          threads.map((thread) => tagThread(id, thread)),
        ),
      ),
    listThreadsById: (threadIds) => {
      const byAccount = new Map<string, string[]>();
      for (const threadId of threadIds) {
        const { account, id } = splitId(threadId);
        byAccount.set(account, [...(byAccount.get(account) ?? []), id]);
      }
      return Promise.all(
        [...byAccount].map(([account, ids]) =>
          invoke<StoredThread[]>("list_threads_by_id", { account, ids }).then((threads) =>
            threads.map((thread) => tagThread(account, thread)),
          ),
        ),
      ).then((lists) => lists.flat());
    },
    search: async (query) => {
      const searches = await Promise.allSettled(
        accounts.map(({ id }) => invoke<StoredThread[]>("search", { account: id, query })),
      );
      const found = searches.map((s) => (s.status === "fulfilled" ? s.value : []));
      return {
        threads: found.flatMap((threads, i) =>
          threads.map((thread) => tagThread(accounts[i].id, thread)),
        ),
        failed: accounts.filter((_, i) => searches[i].status === "rejected").map((a) => a.email),
        more: found.some((threads) => threads.length >= SEARCH_LIMIT),
      };
    },
    searchCached: (query) =>
      perAccount(({ id }) =>
        invoke<string[]>("search_cached", { account: id, query }).then((ids) =>
          ids.map((threadId) => tagId(id, threadId)),
        ),
      ),
    loadThread: (threadId) => {
      const { account, id } = splitId(threadId);
      return invoke<StoredThread>("load_thread", { account, id }).then((thread) =>
        tagThread(account, thread),
      );
    },
    modifyThread: (threadId, change) => invoke("modify_thread", { ...splitId(threadId), change }),
    listSnoozes: () =>
      perAccount(({ id }) =>
        invoke<Snooze[]>("list_snoozes", { account: id }).then((snoozes) =>
          snoozes.map((snooze) => ({ ...snooze, threadId: tagId(id, snooze.threadId) })),
        ),
      ),
    snooze: (threadId, until) => invoke("snooze_thread", { ...splitId(threadId), until }),
    listMuted: () =>
      perAccount(({ id }) =>
        invoke<string[]>("list_muted", { account: id }).then((ids) =>
          ids.map((threadId) => tagId(id, threadId)),
        ),
      ),
    mute: (threadId, muted) => invoke("mute_thread", { ...splitId(threadId), muted }),
    listReminders: () =>
      perAccount(({ id }) =>
        invoke<Reminder[]>("list_reminders", { account: id }).then((reminders) =>
          reminders.map((reminder) => tagReminder(id, reminder)),
        ),
      ),
    setReminder: (reminder) => {
      const { account, id } = splitId(reminder.threadId);
      return invoke("set_reminder", { account, reminder: { ...reminder, threadId: id } });
    },
    dropReminder: (threadId) => invoke("drop_reminder", splitId(threadId)),
    listScheduled: () =>
      perAccount(({ id }) =>
        invoke<StoredScheduled[]>("list_scheduled", { account: id }).then((items) =>
          items.map((item) => tagScheduled(id, item)),
        ),
      ),
    schedule: (from, draft, threadId, sendAt, { remindAt, cancelOnReply = false }) =>
      invoke<StoredScheduled>("schedule_send", {
        account: from,
        draft,
        threadId: threadId && splitId(threadId).id,
        sendAt,
        remindAt,
        cancelOnReply,
      }).then((item) => tagScheduled(from, item)),
    cancelScheduled: (scheduledId) => {
      const { account, id } = splitId(scheduledId);
      return invoke<StoredScheduled>("cancel_scheduled", { account, id }).then((item) =>
        tagScheduled(account, item),
      );
    },
    send: (from, draft, threadId, draftId, remindAt) =>
      invoke<StoredThread | null>("send_message", {
        account: from,
        draft,
        threadId: threadId && splitId(threadId).id,
        draftId: draftId && splitId(draftId).id,
        remindAt,
      }).then((thread) => thread && tagThread(from, thread)),
    saveDraft: (from, draft, threadId, draftId) =>
      invoke<string>("save_draft", {
        account: from,
        draft,
        threadId: threadId && splitId(threadId).id,
        draftId: draftId && splitId(draftId).id,
      }).then((id) => tagId(from, id)),
    deleteDraft: (draftId) => invoke("delete_draft", splitId(draftId)),
    openDraft: (messageId) => {
      const { account, id } = splitId(messageId);
      return invoke<SavedDraft>("open_draft", { account, messageId: id }).then((draft) => ({
        ...draft,
        id: tagId(account, draft.id),
      }));
    },
    saveAttachment: (messageId, attachment, onProgress) => {
      const { account, id } = splitId(messageId);
      const channel = new Channel<number>();
      channel.onmessage = onProgress;
      return invoke("save_attachment", {
        account,
        messageId: id,
        attachment,
        onProgress: channel,
      });
    },
    readAttachment: (messageId, attachment, onProgress) => {
      const { account, id } = splitId(messageId);
      const channel = new Channel<number>();
      channel.onmessage = onProgress;
      return invoke<ArrayBuffer>("read_attachment", {
        account,
        messageId: id,
        attachment,
        onProgress: channel,
      });
    },
    gmailSignature: (account) => invoke<Signature>("gmail_signature", { account }),
    listBlocked: () =>
      perAccount(({ id }) =>
        invoke<string[]>("list_blocked", { account: id }).then((emails) =>
          emails.map((email) => ({ account: id, email })),
        ),
      ),
    block: (account, email) => invoke("block_sender", { account, email }),
    unblock: (account, email) => invoke("unblock_sender", { account, email }),
    showUnread: (count) => {
      getCurrentWindow()
        .setBadgeCount(count || undefined)
        .catch(() => {});
    },
    unsubscribe: (threadId) => {
      const { account, id } = splitId(threadId);
      return invoke<{ open?: string }>("unsubscribe", { account, threadId: id });
    },
    categorize: (account, email, category) =>
      invoke("categorize_sender", { account, email, category }),
    sync: () => invoke("sync_now"),
    sendQueued: () => invoke("send_queued"),
    setup: accountSetup(configured),
    accountDetails,
    updateAccount,
    removeAccount,
    subscribe: (listener) => {
      const syncing = new Set<string>();
      const settle = (account: string, status: SyncStatus) => {
        syncing.delete(account);
        listener.onStatus(syncing.size ? { state: "syncing" } : status);
      };
      const subscriptions = Promise.all([
        listen<string>("sync-started", ({ payload }) => {
          if (!accountWith(payload)) return;
          syncing.add(payload);
          listener.onStatus({ state: "syncing" });
          listener.onAccountStatus(payload, { state: "syncing" });
        }),
        listen<SyncFinished>("sync-finished", ({ payload }) => {
          if (!accountWith(payload.account)) return;
          const { account, changes } = payload;
          settle(account, { state: "idle" });
          listener.onAccountStatus(account, { state: "idle" });
          if (changes.kind === "all") listener.onChanged();
          if (changes.kind === "threads") {
            listener.onChanged(changes.ids.map((id) => tagId(account, id)));
          }
        }),
        listen<SyncFailed>("sync-failed", ({ payload }) => {
          const account = accountWith(payload.account);
          if (!account) return;
          const { kind, message } = payload.error;
          const where = accounts.length > 1 ? `${account.email}: ` : "";
          settle(account.id, { state: "error", kind, message: where + message });
          listener.onAccountStatus(account.id, { state: "error", kind, message });
        }),
      ]);
      return () => {
        subscriptions.then((unlisteners) => unlisteners.forEach((unlisten) => unlisten()));
      };
    },
  };
}
