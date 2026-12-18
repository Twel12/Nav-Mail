import { useEffect } from "react";
import "./Toast.css";

interface Props {
  message: string;
  action?: string;
  hotkey?: string;
  onAction: () => void;
  onDismiss: () => void;
  duration?: number;
}

export function Toast({ message, action, hotkey, onAction, onDismiss, duration = 6000 }: Props) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, duration);
    return () => clearTimeout(timer);
  }, [onDismiss, duration]);

  return (
    <div className="toast" role="status">
      <span className="toast__message">{message}</span>
      {action && (
        <button type="button" className="toast__action" onClick={onAction}>
          {action}
          {hotkey && <kbd>{hotkey}</kbd>}
        </button>
      )}
    </div>
  );
}
