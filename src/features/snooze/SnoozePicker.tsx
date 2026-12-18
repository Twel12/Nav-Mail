import { type FormEvent, useState } from "react";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { snoozeOptions } from "./snoozeOptions";
import "./SnoozePicker.css";

interface Props {
  onPick: (until: number) => void;
  onClose: () => void;
}

function optionTime(ts: number) {
  return new Date(ts).toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function SnoozePicker({ onPick, onClose }: Props) {
  const [now] = useState(() => new Date());
  const [custom, setCustom] = useState("");
  const customUntil = custom ? new Date(custom).getTime() : 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onPick(customUntil);
  };

  return (
    <Modal label="Snooze" className="snooze" onClose={onClose}>
      <header className="snooze__header">Snooze until…</header>
      <div className="snooze__options">
        {snoozeOptions(now).map((option, i) => (
          <button
            key={option.label}
            type="button"
            className="snooze__option"
            autoFocus={i === 0}
            onClick={() => onPick(option.until)}
          >
            <span>{option.label}</span>
            <span className="snooze__time">{optionTime(option.until)}</span>
          </button>
        ))}
      </div>
      <form className="snooze__custom" onSubmit={submit}>
        <input
          type="datetime-local"
          className="snooze__input"
          aria-label="Pick a date and time"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={customUntil <= now.getTime()}>
          Snooze
        </Button>
      </form>
    </Modal>
  );
}
