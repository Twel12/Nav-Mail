import { parseAddresses } from "@/lib/addresses";
import { snippet } from "@/lib/format";
import type { Person, ScheduledMessage, Thread } from "@/types/mail";

export function scheduledThread(item: ScheduledMessage, from: Person): Thread {
  const { draft } = item;
  return {
    id: item.id,
    account: item.account,
    subject: draft.subject,
    labels: [],
    folder: "scheduled",
    unread: false,
    starred: false,
    scheduledAt: item.sendAt,
    held: item.held,
    messages: [
      {
        id: item.id,
        from,
        to: parseAddresses(draft.to),
        cc: parseAddresses(draft.cc),
        bcc: parseAddresses(draft.bcc),
        replyTo: [],
        date: item.sendAt,
        snippet: snippet(draft.body),
        hasAttachments: draft.attachments.length > 0,
        draft: true,
      },
    ],
  };
}
