import type { LucideIcon } from "lucide-react";
import { type ButtonHTMLAttributes, useEffect, useRef, useState } from "react";
import { cx } from "@/lib/cx";
import { Tooltip } from "./Tooltip";
import "./IconButton.css";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string;
  iconSize?: number;
}

const TOOLTIP_DELAY = 400;

export function IconButton({ icon: Icon, label, iconSize = 16, className, ...rest }: Props) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const hide = () => {
    clearTimeout(timer.current);
    setAnchor(null);
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      className={cx("icon-button", className)}
      aria-label={label}
      {...rest}
      onMouseEnter={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        timer.current = setTimeout(() => setAnchor(rect), TOOLTIP_DELAY);
      }}
      onMouseLeave={hide}
      onMouseDown={hide}
    >
      <Icon size={iconSize} />
      {anchor && <Tooltip label={label} anchor={anchor} />}
    </button>
  );
}
