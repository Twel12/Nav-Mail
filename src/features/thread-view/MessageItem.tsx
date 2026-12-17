import { Avatar } from "@/components/Avatar";
import { formatFullDate } from "@/lib/format";
import type { Message } from "@/types/mail";
import { MessageBody } from "./MessageBody";

interface Props {
  message: Message;
  expanded: boolean;
  onToggle: () => void;
}

export function MessageItem({ message, expanded, onToggle }: Props) {
  return (
    <div className="message">
      <button type="button" className="message__header" aria-expanded={expanded} onClick={onToggle}>
        <Avatar person={message.from} size={28} />
        <span className="message__from">
          <span className="message__name">{message.from.name}</span>
          {expanded ? (
            <span className="message__email">to {message.to.map((p) => p.name).join(", ")}</span>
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
