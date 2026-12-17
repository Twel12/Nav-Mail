import type { Theme } from "@/features/theme/useTheme";
import type { Message } from "@/types/mail";
import { EmailFrame } from "./EmailFrame";

export function MessageBody({ message, theme }: { message: Message; theme: Theme }) {
  if (!message.body) return <div className="message__body message__body--loading">Loading…</div>;
  if (message.body.html) return <EmailFrame html={message.body.html} theme={theme} />;
  return <div className="message__body">{message.body.text ?? message.snippet}</div>;
}
