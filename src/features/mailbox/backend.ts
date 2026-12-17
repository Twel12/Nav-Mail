import type {
  Attachment,
  Draft,
  Label,
  Person,
  SavedDraft,
  Thread,
  ThreadChange,
  View,
} from "@/types/mail";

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
  send: (draft: Draft, threadId?: string, draftId?: string) => Promise<Thread>;
  saveDraft: (draft: Draft, threadId?: string, draftId?: string) => Promise<string>;
  deleteDraft: (id: string) => Promise<void>;
  openDraft: (messageId: string) => Promise<SavedDraft>;
  saveAttachment: (
    messageId: string,
    attachment: Attachment,
    onProgress: (downloaded: number) => void,
  ) => Promise<void>;
  listBlocked: () => Promise<string[]>;
  block: (email: string) => Promise<void>;
  unblock: (email: string) => Promise<void>;
  sync: () => Promise<void>;
  subscribe: (listener: SyncListener) => () => void;
  signOut?: () => Promise<void>;
}
