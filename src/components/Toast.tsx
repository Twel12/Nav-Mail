import { useEffect } from "react";
import "./Toast.css";

interface Props {
  message: string;
  action: string;
  hotkey?: string;
  onAction: () => void;
  onDismiss: () => void;
}

const duration = 6000;

export function Toast({ message, action, hotkey, onAction, onDismiss }: Props) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, duration);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  return (
    <div className="toast" role="status">
      <span className="toast__message">{message}</span>
      <button type="button" className="toast__action" onClick={onAction}>
        {action}
        {hotkey && <kbd>{hotkey}</kbd>}
      </button>
    </div>
  );
}
