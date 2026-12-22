import { useEffect } from "react";

export type Hotkeys = Record<string, () => void>;

const textEditingKeys = new Set(["a", "z"]);

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA")
  );
}

function holdsText(target: EventTarget | null) {
  return isTyping(target) || target instanceof HTMLIFrameElement;
}

export function useHotkeys(hotkeys: Hotkeys, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        const key = e.key.toLowerCase();
        const handler = hotkeys[`mod+${key}`];
        if (!handler || (textEditingKeys.has(key) && holdsText(e.target))) return;
        e.preventDefault();
        handler();
        return;
      }
      if (e.altKey || isTyping(e.target)) return;
      const handler = hotkeys[e.key];
      if (!handler) return;
      e.preventDefault();
      handler();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hotkeys, enabled]);
}
