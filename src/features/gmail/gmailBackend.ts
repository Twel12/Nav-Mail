import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { MailBackend } from "@/features/mailbox/backend";
import type { CommandError } from "@/lib/errors";
import type { Label, Person, SavedDraft, Thread } from "@/types/mail";
import { gmailFolders, gmailViews } from "./gmailViews";

export function createGmailBackend(account: Person): MailBackend {
  return {
    account,
    views: gmailViews,
    folders: gmailFolders,
    listLabels: () => invoke<Label[]>("list_labels"),
    listThreads: () => invoke<Thread[]>("list_threads"),
    loadThread: (id) => invoke<Thread>("load_thread", { id }),
    modifyThread: (id, change) => invoke("modify_thread", { id, change }),
    send: (draft, threadId, draftId) =>
      invoke<Thread>("send_message", { draft, threadId, draftId }),
    saveDraft: (draft, threadId, draftId) =>
      invoke<string>("save_draft", { draft, threadId, draftId }),
    deleteDraft: (id) => invoke("delete_draft", { id }),
    openDraft: (messageId) => invoke<SavedDraft>("open_draft", { messageId }),
    saveAttachment: (messageId, attachment, onProgress) => {
      const channel = new Channel<number>();
      channel.onmessage = onProgress;
      return invoke("save_attachment", { messageId, attachment, onProgress: channel });
    },
    listBlocked: () => invoke<string[]>("list_blocked"),
    block: (email) => invoke("block_sender", { email }),
    unblock: (email) => invoke("unblock_sender", { email }),
    sync: () => invoke("sync_now"),
    signOut: () => invoke("sign_out"),
    subscribe: (listener) => {
      const subscriptions = Promise.all([
        listen("sync-started", () => listener.onStatus({ state: "syncing" })),
        listen<boolean>("sync-finished", (event) => {
          listener.onStatus({ state: "idle" });
          if (event.payload) listener.onChanged();
        }),
        listen<CommandError>("sync-failed", (event) =>
          listener.onStatus({ state: "error", ...event.payload }),
        ),
      ]);
      return () => {
        subscriptions.then((unlisteners) => unlisteners.forEach((unlisten) => unlisten()));
      };
    },
  };
}
