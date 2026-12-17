import { Reply } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { BlockEditor } from "@/features/editor/BlockEditor";
import { type Block, blocksToText, newBlock } from "@/features/editor/blocks";
import { replyRecipient } from "@/features/mailbox/messages";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Thread } from "@/types/mail";

export function ReplyBox({ thread }: { thread: Thread }) {
  const { account, reply } = useMailbox();
  const [draft, setDraft] = useState<Block[] | null>(null);
  const recipient = replyRecipient(thread, account);

  const send = () => {
    const body = draft && blocksToText(draft);
    if (!body) return;
    reply(thread.id, body);
    setDraft(null);
  };

  if (!draft) {
    return (
      <div className="thread-view__reply">
        <button type="button" className="reply-prompt" onClick={() => setDraft([newBlock()])}>
          <Avatar person={account} size={24} />
          <span>Reply to {recipient.name}…</span>
        </button>
      </div>
    );
  }

  return (
    <div className="thread-view__reply">
      <div
        className="reply-box"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
          if (e.key === "Escape") setDraft(null);
        }}
      >
        <div className="reply-box__to">
          <Reply size={14} /> {recipient.name}
        </div>
        <BlockEditor
          blocks={draft}
          onChange={setDraft}
          placeholder="Write a reply, or press '/' for commands…"
          autoFocus
        />
        <div className="reply-box__footer">
          <Button onClick={() => setDraft(null)}>Discard</Button>
          <Button variant="primary" onClick={send}>
            Send <kbd>⌘↵</kbd>
          </Button>
        </div>
      </div>
    </div>
  );
}
