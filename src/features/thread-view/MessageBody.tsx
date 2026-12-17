import type { Message } from "@/types/mail";
import { EmailFrame } from "./EmailFrame";

export function MessageBody({ message }: { message: Message }) {
  if (!message.body) return <div className="message__body message__body--loading">Loading…</div>;
  if (message.body.html) return <EmailFrame html={message.body.html} />;
  return <div className="message__body">{message.body.text ?? message.snippet}</div>;
}
