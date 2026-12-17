import { Button } from "@/components/Button";
import type { ReplyMode } from "@/features/mailbox/replies";
import { replyModes } from "./replyModes";

interface Props {
  modes: ReplyMode[];
  onSelect: (mode: ReplyMode) => void;
}

export function ReplyActions({ modes, onSelect }: Props) {
  return (
    <div className="reply-actions">
      {modes.map((mode) => {
        const { label, icon: Icon, hotkey } = replyModes[mode];
        return (
          <Button
            key={mode}
            className="reply-actions__button"
            title={`${label} (${hotkey.toUpperCase()})`}
            onClick={() => onSelect(mode)}
          >
            <Icon size={15} />
            {label}
          </Button>
        );
      })}
    </div>
  );
}
