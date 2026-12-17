import type { Theme } from "@/features/theme/useTheme";
import type { Message } from "@/types/mail";
import { AttachmentList } from "./AttachmentList";
import { EmailFrame } from "./EmailFrame";

export function MessageBody({ message, theme }: { message: Message; theme: Theme }) {
  const { body } = message;
  if (!body) return <div className="message__body message__body--loading">Loading…</div>;
  return (
    <>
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
