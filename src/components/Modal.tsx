import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import "./Modal.css";

interface Props {
  label: string;
  className?: string;
  fullscreenOnMobile?: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function Modal({ label, className, fullscreenOnMobile, onClose, children }: Props) {
  return (
    <div
      className={cx("modal-overlay", fullscreenOnMobile && "modal-overlay--sheet")}
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={cx("modal", className)}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          onClose();
        }}
      >
        {children}
      </div>
    </div>
  );
}
