import { useContext } from "react";
import { MailboxContext, ThreadOperationsContext } from "./mailboxContext";

export function useMailbox() {
  const mailbox = useContext(MailboxContext);
  if (!mailbox) throw new Error("useMailbox must be used inside <MailboxProvider>");
  return mailbox;
}

export function useThreadOperations() {
  const operations = useContext(ThreadOperationsContext);
  if (!operations) throw new Error("useThreadOperations must be used inside <MailboxProvider>");
  return operations;
}
