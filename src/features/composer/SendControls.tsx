import { BellRing, CalendarClock, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { LaterPicker } from "@/features/later/LaterPicker";
import { formatLaterTime } from "@/lib/format";
import { keyLabel } from "@/lib/keys";
import type { SendOptions } from "@/types/mail";
import "./SendControls.css";

interface Props {
  options: SendOptions;
  onOptions: (options: SendOptions) => void;
  replying: boolean;
  canSend: boolean;
  onSend: () => void;
  onSchedule: (sendAt: number) => void;
}

export function SendControls({ options, onOptions, replying, canSend, onSend, onSchedule }: Props) {
  const [picking, setPicking] = useState<"send" | "remind" | null>(null);
  const { remindAt, cancelOnReply = false } = options;
  const close = () => setPicking(null);

  return (
    <div className="send-controls">
      {remindAt ? (
        <button
          type="button"
          className="send-controls__reminder"
          title={`Reminds you if nobody replies by ${formatLaterTime(remindAt)}. Click to remove.`}
          onClick={() => onOptions({ ...options, remindAt: undefined })}
        >
          <BellRing size={13} />
          {formatLaterTime(remindAt)}
          <X size={13} />
        </button>
      ) : (
        <IconButton
          icon={BellRing}
          label="Remind me if no reply"
          onClick={() => setPicking("remind")}
        />
      )}
      <IconButton
        icon={CalendarClock}
        label="Send later"
        onClick={() => setPicking("send")}
        disabled={!canSend}
      />
      <Button variant="primary" onClick={onSend} disabled={!canSend}>
        Send <kbd>{keyLabel("mod+enter")}</kbd>
      </Button>
      {picking === "remind" && (
        <LaterPicker
          title="Remind me if no reply by…"
          action="Remind me"
          onPick={(at) => {
            onOptions({ ...options, remindAt: at });
            close();
          }}
          onClose={close}
        />
      )}
      {picking === "send" && (
        <LaterPicker title="Send later…" action="Schedule" onPick={onSchedule} onClose={close}>
          {replying && (
            <label className="send-controls__cancel">
              <input
                type="checkbox"
                checked={cancelOnReply}
                onChange={(e) => onOptions({ ...options, cancelOnReply: e.target.checked })}
              />
              Don't send if they reply first
            </label>
          )}
        </LaterPicker>
      )}
    </div>
  );
}
