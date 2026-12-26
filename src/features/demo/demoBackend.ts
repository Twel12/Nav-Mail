import type { MailBackend, SyncListener } from "@/features/mailbox/backend";
import { endsReminder } from "@/features/mailbox/reminders";
import {
  applyChange,
  createMessage,
  createSentThread,
  sentBy,
  withCategory,
} from "@/features/mailbox/threads";
import type {
  BlockedSender,
  Draft,
  Message,
  Reminder,
  ScheduledMessage,
  Thread,
} from "@/types/mail";
import { demoAccount, demoLabels, demoThreads } from "./demoData";
import { demoFile } from "./demoFiles";
import { demoCategories, demoFolders, demoViews } from "./demoViews";

export function createDemoBackend(
  initialThreads: Thread[] = demoThreads,
  leaveDemo?: () => void,
): MailBackend {
  let threads = initialThreads;
  let blocked: BlockedSender[] = [];
  const snoozes = new Map<string, number>();
  const muted = new Set<string>();
  const reminders = new Map<string, Reminder>();
  let scheduled: ScheduledMessage[] = [];
  let listener: SyncListener | undefined;
  const drafts = new Map<string, Draft>();
  const find = (id: string) => threads.find((thread) => thread.id === id)!;
  const holding = (messageId: string) =>
    threads.find((thread) => thread.messages.some((message) => message.id === messageId));
  const save = (thread: Thread) => {
    threads = [thread, ...threads.filter((t) => t.id !== thread.id)];
    return thread;
  };
  const withDraft = (thread: Thread, id: string, message?: Message): Thread => ({
    ...thread,
    messages: [...thread.messages.filter((m) => m.id !== id), ...(message ? [message] : [])],
  });

  const matching = (query: string) => {
    const q = query.toLowerCase();
    return threads.filter(
      (thread) =>
        thread.subject.toLowerCase().includes(q) ||
        thread.messages.some((message) =>
          [message.snippet, message.body?.text ?? ""].some((text) =>
            text.toLowerCase().includes(q),
          ),
        ),
    );
  };

  const deleteDraft = async (id: string) => {
    drafts.delete(id);
    const thread = holding(id);
    if (!thread) return;
    const next = withDraft(thread, id);
    if (next.messages.length) save(next);
    else threads = threads.filter((t) => t.id !== thread.id);
  };

  const remind = (threadId: string, at?: number) => {
    if (at) reminders.set(threadId, { threadId, at, lastReceived: 0, due: false });
  };

  return {
    accounts: [demoAccount],
    leaveDemo,
    accountDetails: async () => ({
      conversations: threads.length,
      scheduled: scheduled.length,
      queued: 0,
      checkedAt: Date.now(),
      size: 0,
    }),
    signedOut: [],
    views: demoViews,
    folders: demoFolders,
    categories: demoCategories,
    listLabels: async () => demoLabels,
    listThreads: async () => threads,
    listThreadsById: async (ids) => threads.filter((thread) => ids.includes(thread.id)),
    loadThread: async (id) => find(id),
    search: async (query) => ({ threads: matching(query), failed: [], more: false }),
    searchCached: async (query) => matching(query).map((thread) => thread.id),
    modifyThreads: async (ids, change) => {
      for (const id of ids) {
        if (change.folder) {
          snoozes.delete(id);
          const reminder = reminders.get(id);
          if (reminder && endsReminder(reminder, change.folder)) reminders.delete(id);
        }
        if (change.folder === "inbox") muted.delete(id);
        save(applyChange(find(id), change));
      }
    },
    listSnoozes: async () => [...snoozes].map(([threadId, until]) => ({ threadId, until })),
    listMuted: async () => [...muted],
    mute: async (id, on) => {
      if (on) muted.add(id);
      else muted.delete(id);
    },
    listReminders: async () => [...reminders.values()],
    setReminder: async (reminder) => {
      reminders.set(reminder.threadId, reminder);
    },
    dropReminder: async (id) => {
      reminders.delete(id);
    },
    listScheduled: async () => scheduled,
    schedule: async (_from, draft, threadId, sendAt, { remindAt, cancelOnReply }) => {
      const item = {
        id: crypto.randomUUID(),
        account: demoAccount.id,
        threadId,
        draft,
        sendAt,
        remindAt,
        unlessAfter: cancelOnReply ? 0 : undefined,
      };
      scheduled = [...scheduled, item];
      return item;
    },
    cancelScheduled: async (id) => {
      const item = scheduled.find((s) => s.id === id)!;
      scheduled = scheduled.filter((s) => s !== item);
      return item;
    },
    snooze: async (id, until) => {
      snoozes.set(id, until);
      save(applyChange(find(id), { folder: "archive" }));
    },
    send: async (_from, draft, threadId, draftId, remindAt) => {
      const draftThread = draftId ? holding(draftId) : undefined;
      if (draftId) await deleteDraft(draftId);
      if (!threadId) {
        const thread = createSentThread(draft, demoAccount);
        const id = draftThread?.id ?? thread.id;
        remind(id, remindAt);
        return save({ ...thread, id });
      }
      const thread = find(threadId);
      remind(threadId, remindAt);
      return save({ ...thread, messages: [...thread.messages, createMessage(demoAccount, draft)] });
    },
    saveDraft: async (_from, draft, threadId, draftId) => {
      const id = draftId ?? crypto.randomUUID();
      drafts.set(id, draft);
      const message = { ...createMessage(demoAccount, draft), id, draft: true };
      if (threadId) {
        save(withDraft(find(threadId), id, message));
        return id;
      }
      const thread = createSentThread(draft, demoAccount);
      save({ ...thread, id: holding(id)?.id ?? thread.id, folder: "drafts", messages: [message] });
      return id;
    },
    deleteDraft,
    openDraft: async (messageId) => {
      const thread = holding(messageId)!;
      const message = thread.messages.find((m) => m.id === messageId)!;
      const draft = drafts.get(messageId);
      return {
        id: messageId,
        to: message.to,
        cc: message.cc,
        bcc: message.bcc,
        subject: draft?.subject ?? thread.subject,
        text: message.body?.text ?? "",
        attachments: draft?.attachments ?? [],
      };
    },
    saveAttachment: async (_messageId, attachment, onProgress) => {
      for (let step = 1; step <= 10; step++) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        onProgress((attachment.size * step) / 10);
      }
    },
    readAttachment: async (_messageId, attachment, onProgress) => {
      onProgress(attachment.size);
      return demoFile(attachment);
    },
    gmailSignature: async () => ({
      text: "Alex Morgan\nProduct designer",
      html: "<div>Alex Morgan</div><div>Product designer</div>",
    }),
    listBlocked: async () => blocked,
    block: async (account, email) => {
      blocked = [...blocked, { account, email: email.toLowerCase() }];
    },
    unsubscribe: async () => ({}),
    showUnread: () => {},
    categorize: async (_account, email, id) => {
      const category = demoCategories.find((c) => c.id === id)!;
      threads = threads.map((t) =>
        sentBy(t, email) ? withCategory(t, category, demoCategories) : t,
      );
    },
    unblock: async (account, email) => {
      blocked = blocked.filter((b) => b.account !== account || b.email !== email.toLowerCase());
    },
    sync: async () => listener?.onChanged(),
    sendQueued: async () => {},
    subscribe: (next) => {
      listener = next;
      return () => {
        listener = undefined;
      };
    },
  };
}
