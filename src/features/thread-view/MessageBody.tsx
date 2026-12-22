import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/Button";
import type { Theme } from "@/features/theme/useTheme";
import type { Account, Message } from "@/types/mail";
import { AttachmentList } from "./AttachmentList";
import { EmailFrame } from "./EmailFrame";
import { InviteCard } from "./InviteCard";
import { senderWarning } from "./senderWarning";

interface Props {
  message: Message;
  account: Account;
  onRetry?: () => void;
  theme: Theme;
}

export function MessageBody({ message, account, onRetry, theme }: Props) {
  const { body } = message;
  if (!body && onRetry) {
    return (
      <div className="message__body message__body--failed">
        <span>Couldn't load this message.</span>
        <Button onClick={onRetry}>Try again</Button>
      </div>
    );
  }
  if (!body) return <div className="message__body message__body--loading">Loading…</div>;
  const warning = senderWarning(message);
  return (
    <>
      {warning && (
        <div className="sender-warning" role="alert">
          <ShieldAlert size={16} className="sender-warning__icon" />
          <span>{warning}</span>
        </div>
      )}
      {body.calendar && <InviteCard calendar={body.calendar} account={account} />}
      {body.html ? (
        <EmailFrame html={body.html} theme={theme} />
      ) : (
        <div className="message__body">{body.text ?? message.snippet}</div>
      )}
      {body.attachments.length > 0 && (
        <AttachmentList messageId={message.id} attachments={body.attachments} />
      )}
    </>
  );
}
