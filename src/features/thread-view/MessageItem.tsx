import { Avatar } from "@/components/Avatar";
import { formatAddresses } from "@/lib/addresses";
import { formatFullDate } from "@/lib/format";
import type { Message, Person } from "@/types/mail";
import { MessageBody } from "./MessageBody";

interface Props {
  message: Message;
  expanded: boolean;
  onToggle: () => void;
}

function names(people: Person[]) {
  return people.map((person) => person.name || person.email).join(", ");
}

function recipientLine({ to, cc, bcc }: Message) {
  return [
    `to ${names(to)}`,
    cc.length > 0 && `cc ${names(cc)}`,
    bcc.length > 0 && `bcc ${names(bcc)}`,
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

export function MessageItem({ message, expanded, onToggle }: Props) {
  return (
    <div className="message">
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
      {expanded && <MessageBody message={message} />}
    </div>
  );
}
