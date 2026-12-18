import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "./Tooltip.css";

const EDGE = 8;
const GAP = 6;

export function Tooltip({ label, anchor }: { label: string; anchor: DOMRect }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const tip = ref.current!;
    const { width, height } = tip.getBoundingClientRect();
    const centered = anchor.left + anchor.width / 2 - width / 2;
    const below = anchor.bottom + GAP;
    tip.style.left = `${Math.max(EDGE, Math.min(centered, innerWidth - width - EDGE))}px`;
    tip.style.top = `${below + height > innerHeight - EDGE ? anchor.top - GAP - height : below}px`;
  }, [anchor]);

  return createPortal(
    <div ref={ref} className="tooltip" role="tooltip">
      {label}
    </div>,
    document.body,
  );
}
