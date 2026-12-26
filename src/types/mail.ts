import type { ReactNode } from "react";

export type LabelColor =
  "gray" | "brown" | "orange" | "yellow" | "green" | "blue" | "purple" | "pink" | "red";

export interface Label {
  id: string;
  account: string;
  name: string;
  color: LabelColor;
}

export interface Person {
  name: string;
  email: string;
}

export interface Servers {
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  username: string;
}

export type AccountKind = { type: "gmail" } | ({ type: "imap" } & Servers);

export interface Account extends Person {
  id: string;
  kind: AccountKind;
  label: string;
  notify: boolean;
}

export interface AccountDetails {
  conversations: number;
  scheduled: number;
  queued: number;
  checkedAt: number | null;
  size: number;
}

export interface ImapLogin extends Person {
  password: string;
  servers: Servers;
}

export interface BlockedSender {
  account: string;
  email: string;
}

export interface Attachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface MessageBody {
  text: string | null;
  html: string | null;
  attachments: Attachment[];
  calendar?: string;
  unverified?: boolean;
}

export interface Message {
  id: string;
  from: Person;
  to: Person[];
  cc: Person[];
  bcc: Person[];
  replyTo: Person[];
  date: number;
  snippet: string;
  hasAttachments: boolean;
  draft?: boolean;
  body?: MessageBody;
  unsubscribe?: Unsubscribe;
}

export interface Unsubscribe {
  url?: string;
  mailto?: string;
  oneClick: boolean;
}

export type Folder = "inbox" | "archive" | "spam" | "trash" | "sent" | "drafts" | "scheduled";

export interface Thread {
  id: string;
  account: string;
  subject: string;
  messages: Message[];
  labels: string[];
  folder: Folder;
  unread: boolean;
  starred: boolean;
  snoozedUntil?: number;
  muted?: boolean;
  scheduledAt?: number;
  held?: boolean;
  reminder?: Reminder;
}

export interface Reminder {
  threadId: string;
  at: number;
  lastReceived: number;
  due: boolean;
}

export interface SendOptions {
  remindAt?: number;
  cancelOnReply?: boolean;
}

export interface ScheduledMessage {
  id: string;
  account: string;
  threadId?: string;
  draft: Draft;
  sendAt: number;
  remindAt?: number;
  unlessAfter?: number;
  held?: boolean;
}

export interface Signature {
  text: string;
  html: string;
}

export interface Snooze {
  threadId: string;
  until: number;
}

export interface Category {
  id: string;
  label: string;
  name: string;
  icon: ReactNode;
}

export interface View {
  id: string;
  name: string;
  icon: ReactNode;
  search?: string;
  matches: (thread: Thread) => boolean;
}

export interface ThreadChange {
  folder?: Folder;
  unread?: boolean;
  starred?: boolean;
}

export interface Recipients {
  to: string;
  cc: string;
  bcc: string;
}

export interface OutgoingAttachment {
  filename: string;
  mimeType: string;
  size: number;
  data: string;
}

export interface Draft extends Recipients {
  subject: string;
  body: string;
  html: string;
  attachments: OutgoingAttachment[];
  calendar?: string;
}

export interface SavedDraft {
  id: string;
  to: Person[];
  cc: Person[];
  bcc: Person[];
  subject: string;
  text: string;
  attachments: OutgoingAttachment[];
}

export type ResumableDraft = Omit<SavedDraft, "id"> & { id?: string; options?: SendOptions };
