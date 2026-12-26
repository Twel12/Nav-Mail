import type { Ref } from "react";
import { Avatar } from "@/components/Avatar";
import { displayNames, formatAddresses } from "@/lib/addresses";
import type { Theme } from "@/features/theme/useTheme";
import { formatFullDate } from "@/lib/format";
import type { Account, Message } from "@/types/mail";
import { MessageBody } from "./MessageBody";

interface Props {
  ref?: Ref<HTMLDivElement>;
  message: Message;
  account: Account;
  expanded: boolean;
  onToggle: () => void;
  onRetry?: () => void;
  theme: Theme;
}

function recipientLine({ to, cc, bcc }: Message) {
  return [
    `to ${displayNames(to)}`,
    cc.length > 0 && `cc ${displayNames(cc)}`,
    bcc.length > 0 && `bcc ${displayNames(bcc)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function recipientTitle({ to, cc, bcc }: Message) {
  return [
    `To: ${formatAddresses(to)}`,
    cc.length > 0 && `Cc: ${formatAddresses(cc)}`,
    bcc.length > 0 && `Bcc: ${formatAddresses(bcc)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function MessageItem({ ref, message, account, expanded, onToggle, onRetry, theme }: Props) {
  return (
    <div ref={ref} className="message">
      <button type="button" className="message__header" aria-expanded={expanded} onClick={onToggle}>
        <Avatar person={message.from} size={28} />
        <span className="message__from">
          <span className="message__name">{message.from.name}</span>
          {expanded ? (
            <span className="message__email" title={recipientTitle(message)}>
              {recipientLine(message)}
            </span>
          ) : (
            <span className="message__snippet">{message.snippet}</span>
          )}
        </span>
        <span className="message__date">{formatFullDate(message.date)}</span>
      </button>
      {expanded && (
        <MessageBody message={message} account={account} onRetry={onRetry} theme={theme} />
      )}
    </div>
  );
}
