import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { MailBackend } from "@/features/mailbox/backend";
import type { CommandError } from "@/lib/errors";
import type { Label, Person, Thread } from "@/types/mail";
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
    send: (draft) => invoke<Thread>("send_message", { draft }),
    reply: (threadId, body) => invoke<Thread>("reply", { threadId, body }),
    sync: () => invoke("sync_now"),
    signOut: () => invoke("sign_out"),
    subscribe: (listener) => {
      const subscriptions = Promise.all([
        listen("sync-started", () => listener.onStatus({ state: "syncing" })),
        listen("sync-finished", () => {
          listener.onStatus({ state: "idle" });
          listener.onChanged();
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
