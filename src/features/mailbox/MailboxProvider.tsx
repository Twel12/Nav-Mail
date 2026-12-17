import { type ReactNode, useReducer } from "react";
import type { Label, Person, Thread } from "@/types/mail";
import { type Mailbox, MailboxContext } from "./mailboxContext";
import { mailboxReducer } from "./mailboxReducer";
import { createMessage, createSentThread, replyRecipient } from "./messages";

interface Props {
  account: Person;
  labels: Label[];
  initialThreads: Thread[];
  children: ReactNode;
}

export function MailboxProvider({ account, labels, initialThreads, children }: Props) {
  const [threads, dispatch] = useReducer(mailboxReducer, initialThreads);

  const mailbox: Mailbox = {
    account,
    labels,
    threads,
    archive: (id) => dispatch({ type: "move", id, folder: "archive" }),
    trash: (id) => dispatch({ type: "move", id, folder: "trash" }),
    moveToInbox: (id) => dispatch({ type: "move", id, folder: "inbox" }),
    setUnread: (id, unread) => dispatch({ type: "setUnread", id, unread }),
    toggleStar: (id) => dispatch({ type: "toggleStar", id }),
    send: (draft) => dispatch({ type: "add", thread: createSentThread(draft, account) }),
    reply: (id, body) => {
      const thread = threads.find((t) => t.id === id)!;
      const message = createMessage(account, [replyRecipient(thread, account)], body);
      dispatch({ type: "append", id, message });
    },
  };

  return <MailboxContext.Provider value={mailbox}>{children}</MailboxContext.Provider>;
}
