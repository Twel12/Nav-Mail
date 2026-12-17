import type { MailBackend } from "@/features/mailbox/backend";
import {
  applyChange,
  createMessage,
  createSentThread,
  replyRecipient,
} from "@/features/mailbox/threads";
import type { Thread } from "@/types/mail";
import { demoAccount, demoLabels, demoThreads } from "./demoData";
import { demoFolders, demoViews } from "./demoViews";

export function createDemoBackend(initialThreads: Thread[] = demoThreads): MailBackend {
  let threads = initialThreads;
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
    send: async (draft) => save(createSentThread(draft, demoAccount)),
    reply: async (threadId, body) => {
      const thread = find(threadId);
      const message = createMessage(demoAccount, [replyRecipient(thread, demoAccount)], body);
      return save({ ...thread, messages: [...thread.messages, message] });
    },
    sync: async () => {},
    subscribe: () => () => {},
  };
}
