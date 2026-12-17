import type { Draft, Label, Person, Thread, ThreadChange, View } from "@/types/mail";

export type SyncStatus =
  { state: "idle" } | { state: "syncing" } | { state: "error"; kind: string; message: string };

export interface SyncListener {
  onStatus: (status: SyncStatus) => void;
  onChanged: () => void;
}

export interface MailBackend {
  account: Person;
  views: View[];
  folders: View[];
  listLabels: () => Promise<Label[]>;
  listThreads: () => Promise<Thread[]>;
  loadThread: (id: string) => Promise<Thread>;
  modifyThread: (id: string, change: ThreadChange) => Promise<void>;
  send: (draft: Draft) => Promise<Thread>;
  reply: (threadId: string, body: string) => Promise<Thread>;
  sync: () => Promise<void>;
  subscribe: (listener: SyncListener) => () => void;
  signOut?: () => Promise<void>;
}
