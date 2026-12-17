import { useEffect } from "react";

export type Hotkeys = Record<string, () => void>;

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA")
  );
}

export function useHotkeys(hotkeys: Hotkeys, enabled: boolean) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        const handler = hotkeys[`mod+${e.key.toLowerCase()}`];
        if (!handler) return;
        e.preventDefault();
        handler();
        return;
      }
      if (!enabled || e.altKey || isTyping(e.target)) return;
      const handler = hotkeys[e.key];
      if (!handler) return;
      e.preventDefault();
      handler();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hotkeys, enabled]);
}
