import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { cx } from "@/lib/cx";
import "./IconButton.css";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string;
  iconSize?: number;
}

export function IconButton({ icon: Icon, label, iconSize = 16, className, ...rest }: Props) {
  return (
    <button
      type="button"
      className={cx("icon-button", className)}
      title={label}
      aria-label={label}
      {...rest}
    >
      <Icon size={iconSize} />
    </button>
  );
}
