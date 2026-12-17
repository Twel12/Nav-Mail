import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

interface Props {
  icon: ReactNode;
  name: string;
  active?: boolean;
  onClick: () => void;
  children?: ReactNode;
}

export function SidebarItem({ icon, name, active, onClick, children }: Props) {
  return (
    <button
      type="button"
      className={cx("sidebar-item", active && "is-active")}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
    >
      <span className="sidebar-item__icon">{icon}</span>
      <span className="sidebar-item__name">{name}</span>
      {children}
    </button>
  );
}
