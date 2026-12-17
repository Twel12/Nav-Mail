import { useEffect, useState } from "react";

const storageKey = "sidebarWidth";

export const SIDEBAR_WIDTH = { min: 180, max: 400, initial: 240 };

export function clampWidth(width: number) {
  return Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, width)));
}

function savedWidth() {
  const saved = Number(localStorage.getItem(storageKey));
  return saved ? clampWidth(saved) : SIDEBAR_WIDTH.initial;
}

export function useSidebarWidth() {
  const [width, setWidth] = useState(savedWidth);

  useEffect(() => {
    localStorage.setItem(storageKey, String(width));
  }, [width]);

  return [width, (next: number) => setWidth(clampWidth(next))] as const;
}
