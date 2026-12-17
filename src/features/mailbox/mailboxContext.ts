import { createContext } from "react";
import type { Draft, Label, Person, SavedDraft, Thread, View } from "@/types/mail";
import type { MailBackend, SyncStatus } from "./backend";
import type { ThreadState } from "./threads";

export interface Mailbox {
  account: Person;
  labels: Label[];
  views: View[];
  folders: View[];
  threads: Thread[];
  loaded: boolean;
  status: SyncStatus;
  blocked: string[];
  archive: (id: string) => void;
  trash: (id: string) => void;
  reportSpam: (id: string) => void;
  moveToInbox: (id: string) => void;
  setUnread: (id: string, unread: boolean) => void;
  setStarred: (id: string, starred: boolean) => void;
  block: (id: string, email: string) => void;
  unblock: (email: string) => void;
  restore: (states: ThreadState[]) => void;
  send: (draft: Draft, threadId?: string, draftId?: string) => void;
  saveDraft: (draft: Draft, threadId?: string, draftId?: string) => Promise<string | undefined>;
  deleteDraft: (id: string) => Promise<void>;
  openDraft: (messageId: string) => Promise<SavedDraft | undefined>;
  loadThread: (id: string) => void;
  saveAttachment: MailBackend["saveAttachment"];
  sync: () => void;
  signOut?: () => void;
}

export const MailboxContext = createContext<Mailbox | null>(null);
