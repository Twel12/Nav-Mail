import { createContext } from "react";
import type {
  Account,
  BlockedSender,
  Category,
  Draft,
  Label,
  SavedDraft,
  SendOptions,
  Thread,
  View,
} from "@/types/mail";
import type { FoundMail, MailBackend } from "./backend";
import type { ThreadState } from "./threads";

export interface Unsent {
  key: number;
  from: string;
  draft: Draft;
  threadId?: string;
  draftId?: string;
  options: SendOptions;
}

export interface ScheduledNotice {
  key: number;
  id: string;
  sendAt: number;
  offline: boolean;
}

export type SearchResult = Omit<FoundMail, "threads"> & { ids: string[] };

export interface Mailbox {
  accounts: Account[];
  signedOut: Account[];
  labels: Label[];
  views: View[];
  folders: View[];
  categories: Category[];
  threads: Thread[];
  loaded: boolean;
  blocked: BlockedSender[];
  archive: (ids: string[]) => void;
  trash: (ids: string[]) => void;
  reportSpam: (ids: string[]) => void;
  moveToInbox: (ids: string[]) => void;
  setUnread: (ids: string[], unread: boolean) => void;
  setStarred: (ids: string[], starred: boolean) => void;
  snooze: (id: string, until: number) => void;
  mute: (id: string, muted: boolean) => void;
  dropReminder: (id: string) => void;
  block: (id: string, email: string) => void;
  blockAddress: (account: string, email: string) => void;
  unblock: (account: string, email: string) => void;
  categorize: (account: string, email: string, category: Category) => void;
  unsubscribe: (id: string) => void;
  restore: (states: ThreadState[]) => void;
  send: (
    from: string,
    draft: Draft,
    options: SendOptions,
    threadId?: string,
    draftId?: string,
  ) => void;
  respondToInvite: (from: string, draft: Draft) => Promise<void>;
  unsent: Unsent | null;
  undoSend: () => Unsent | undefined;
  sendLater: (
    from: string,
    draft: Draft,
    threadId: string | undefined,
    draftId: string | undefined,
    sendAt: number,
    options: SendOptions,
  ) => void;
  scheduledNotice: ScheduledNotice | null;
  dismissScheduled: () => void;
  notSent: Unsent | null;
  dismissNotSent: () => void;
  editScheduled: (id: string) => Promise<Unsent | undefined>;
  unschedule: (id: string) => void;
  saveDraft: (
    from: string,
    draft: Draft,
    threadId?: string,
    draftId?: string,
  ) => Promise<string | undefined>;
  deleteDraft: (id: string) => Promise<void>;
  openDraft: (messageId: string) => Promise<SavedDraft | undefined>;
  loadThread: (id: string) => Promise<void>;
  search: (query: string) => Promise<SearchResult>;
  searchCached: (query: string) => Promise<string[]>;
  saveAttachment: MailBackend["saveAttachment"];
  readAttachment: MailBackend["readAttachment"];
  gmailSignature: MailBackend["gmailSignature"];
  sync: () => void;
  setup: MailBackend["setup"];
  leaveDemo: MailBackend["leaveDemo"];
  accountDetails: MailBackend["accountDetails"];
  updateAccount?: (account: Account) => void;
  removeAccount?: (account: string) => Promise<void>;
  accountsChanged: () => void;
}

export type ThreadOperations = Pick<
  Mailbox,
  "archive" | "trash" | "reportSpam" | "moveToInbox" | "setUnread" | "setStarred" | "unschedule"
>;

export const MailboxContext = createContext<Mailbox | null>(null);
export const ThreadOperationsContext = createContext<ThreadOperations | null>(null);
