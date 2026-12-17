import type { MailBackend } from "@/features/mailbox/backend";
import { applyChange, createMessage, createSentThread } from "@/features/mailbox/threads";
import type { Thread } from "@/types/mail";
import { demoAccount, demoLabels, demoThreads } from "./demoData";
import { demoFolders, demoViews } from "./demoViews";

export function createDemoBackend(initialThreads: Thread[] = demoThreads): MailBackend {
  let threads = initialThreads;
  let blocked: string[] = [];
  const find = (id: string) => threads.find((thread) => thread.id === id)!;
  const save = (thread: Thread) => {
    threads = [thread, ...threads.filter((t) => t.id !== thread.id)];
    return thread;
  };

  return {
    account: demoAccount,
    views: demoViews,
    folders: demoFolders,
    listLabels: async () => demoLabels,
    listThreads: async () => threads,
    loadThread: async (id) => find(id),
    modifyThread: async (id, change) => {
      save(applyChange(find(id), change));
    },
    send: async (draft, threadId) => {
      if (!threadId) return save(createSentThread(draft, demoAccount));
      const thread = find(threadId);
      return save({ ...thread, messages: [...thread.messages, createMessage(demoAccount, draft)] });
    },
    saveAttachment: async (_messageId, attachment, onProgress) => {
      for (let step = 1; step <= 10; step++) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        onProgress((attachment.size * step) / 10);
      }
    },
    listBlocked: async () => blocked,
    block: async (email) => {
      blocked = [...blocked, email.toLowerCase()];
    },
    unblock: async (email) => {
      blocked = blocked.filter((address) => address !== email.toLowerCase());
    },
    sync: async () => {},
    subscribe: () => () => {},
  };
}
