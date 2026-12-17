import { createContext } from "react";
import type { Draft, Label, Person, Thread } from "@/types/mail";

export interface Mailbox {
  account: Person;
  labels: Label[];
  threads: Thread[];
  archive: (id: string) => void;
  trash: (id: string) => void;
  moveToInbox: (id: string) => void;
  setUnread: (id: string, unread: boolean) => void;
  toggleStar: (id: string) => void;
  send: (draft: Draft) => void;
  reply: (id: string, body: string) => void;
}

export const MailboxContext = createContext<Mailbox | null>(null);
