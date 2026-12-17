import type { LucideIcon } from "lucide-react";
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { cx } from "@/lib/cx";
import "./ContextMenu.css";

export interface MenuItem {
  id: string;
  label: string;
  icon: LucideIcon;
  hotkey?: string;
  danger?: boolean;
  run: () => void;
}

interface Props {
  x: number;
  y: number;
  sections: MenuItem[][];
  onClose: () => void;
}

const EDGE = 8;

export function ContextMenu({ x, y, sections, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const items = sections.flat();

  useLayoutEffect(() => {
    const menu = ref.current!;
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(EDGE, Math.min(x, innerWidth - width - EDGE))}px`;
    menu.style.top = `${Math.max(EDGE, Math.min(y, innerHeight - height - EDGE))}px`;
    menu.focus();
  }, [x, y]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current!.contains(event.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  const choose = (item: MenuItem) => {
    onClose();
    item.run();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === "Escape") return onClose();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const buttons = [...ref.current!.querySelectorAll("button")];
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      const from = current === -1 && step === -1 ? 0 : current;
      buttons[(from + step + buttons.length) % buttons.length].focus();
      return;
    }
    const item = items.find((i) => i.hotkey === event.key);
    if (item) {
      event.preventDefault();
      choose(item);
    }
  };

  return createPortal(
    <div
      ref={ref}
      className="context-menu"
      role="menu"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {sections
        .filter((section) => section.length > 0)
        .map((section, index) => (
          <div key={index} className="context-menu__section">
            {section.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className={cx("context-menu__item", item.danger && "is-danger")}
                onClick={() => choose(item)}
              >
                <item.icon size={15} className="context-menu__icon" />
                <span className="context-menu__label">{item.label}</span>
                {item.hotkey && (
                  <kbd className="context-menu__hotkey">{item.hotkey.toUpperCase()}</kbd>
                )}
              </button>
            ))}
          </div>
        ))}
    </div>,
    document.body,
  );
}
