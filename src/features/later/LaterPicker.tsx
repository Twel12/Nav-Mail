import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { laterOptions } from "./laterOptions";
import "./LaterPicker.css";

interface Props {
  title: string;
  action: string;
  onPick: (until: number) => void;
  onClose: () => void;
  children?: ReactNode;
}

function optionTime(ts: number) {
  return new Date(ts).toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function LaterPicker({ title, action, onPick, onClose, children }: Props) {
  const [now] = useState(() => new Date());
  const [custom, setCustom] = useState("");
  const customUntil = custom ? new Date(custom).getTime() : 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onPick(customUntil);
  };

  return (
    <Modal label={title} className="later" onClose={onClose}>
      <header className="later__header">{title}</header>
      <div className="later__options">
        {laterOptions(now).map((option, i) => (
          <button
            key={option.label}
            type="button"
            className="later__option"
            autoFocus={i === 0}
            onClick={() => onPick(option.until)}
          >
            <span>{option.label}</span>
            <span className="later__time">{optionTime(option.until)}</span>
          </button>
        ))}
      </div>
      <form className="later__custom" onSubmit={submit}>
        <input
          type="datetime-local"
          className="later__input"
          aria-label="Pick a date and time"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={customUntil <= now.getTime()}>
          {action}
        </Button>
      </form>
      {children}
    </Modal>
  );
}
