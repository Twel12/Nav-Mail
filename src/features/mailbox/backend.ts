import type {
  Account,
  AccountDetails,
  Attachment,
  BlockedSender,
  Category,
  Reminder,
  ScheduledMessage,
  SendOptions,
  Snooze,
  Draft,
  Label,
  SavedDraft,
  Signature,
  Thread,
  ThreadChange,
  View,
} from "@/types/mail";
import type { AccountSetup } from "@/features/accounts/session";

export type SyncStatus =
  { state: "idle" } | { state: "syncing" } | { state: "error"; kind: string; message: string };

export interface SyncListener {
  onStatus: (status: SyncStatus) => void;
  onAccountStatus: (account: string, status: SyncStatus) => void;
  onChanged: (threadIds?: string[]) => void;
}

export interface FoundMail {
  threads: Thread[];
  failed: string[];
  more: boolean;
}

export interface MailBackend {
  accounts: Account[];
  signedOut: Account[];
  views: View[];
  folders: View[];
  categories: Category[];
  listLabels: () => Promise<Label[]>;
  listThreads: () => Promise<Thread[]>;
  listThreadsById: (threadIds: string[]) => Promise<Thread[]>;
  loadThread: (id: string) => Promise<Thread>;
  search: (query: string) => Promise<FoundMail>;
  searchCached: (query: string) => Promise<string[]>;
  modifyThreads: (ids: string[], change: ThreadChange) => Promise<void>;
  listSnoozes: () => Promise<Snooze[]>;
  snooze: (id: string, until: number) => Promise<void>;
  listMuted: () => Promise<string[]>;
  mute: (id: string, muted: boolean) => Promise<void>;
  listReminders: () => Promise<Reminder[]>;
  setReminder: (reminder: Reminder) => Promise<void>;
  dropReminder: (threadId: string) => Promise<void>;
  listScheduled: () => Promise<ScheduledMessage[]>;
  schedule: (
    from: string,
    draft: Draft,
    threadId: string | undefined,
    sendAt: number,
    options: SendOptions,
  ) => Promise<ScheduledMessage>;
  cancelScheduled: (id: string) => Promise<ScheduledMessage>;
  send: (
    from: string,
    draft: Draft,
    threadId?: string,
    draftId?: string,
    remindAt?: number,
  ) => Promise<Thread | null>;
  saveDraft: (from: string, draft: Draft, threadId?: string, draftId?: string) => Promise<string>;
  deleteDraft: (id: string) => Promise<void>;
  openDraft: (messageId: string) => Promise<SavedDraft>;
  saveAttachment: (
    messageId: string,
    attachment: Attachment,
    onProgress: (downloaded: number) => void,
  ) => Promise<void>;
  readAttachment: (
    messageId: string,
    attachment: Attachment,
    onProgress: (downloaded: number) => void,
  ) => Promise<ArrayBuffer>;
  gmailSignature: (account: string) => Promise<Signature>;
  listBlocked: () => Promise<BlockedSender[]>;
  block: (account: string, email: string) => Promise<void>;
  unblock: (account: string, email: string) => Promise<void>;
  categorize: (account: string, email: string, category: string) => Promise<void>;
  unsubscribe: (threadId: string) => Promise<{ open?: string }>;
  showUnread: (count: number) => void;
  sync: () => Promise<void>;
  sendQueued: () => Promise<void>;
  subscribe: (listener: SyncListener) => () => void;
  setup?: AccountSetup;
  leaveDemo?: () => void;
  accountDetails: (account: string) => Promise<AccountDetails>;
  updateAccount?: (account: Account) => Promise<void>;
  removeAccount?: (account: string) => Promise<void>;
}
