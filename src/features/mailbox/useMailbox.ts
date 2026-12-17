import { useContext } from "react";
import { MailboxContext } from "./mailboxContext";

export function useMailbox() {
  const mailbox = useContext(MailboxContext);
  if (!mailbox) throw new Error("useMailbox must be used inside <MailboxProvider>");
  return mailbox;
}
