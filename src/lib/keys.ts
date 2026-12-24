import type { KeyboardEvent } from "react";

export const isMac = /Macintosh/.test(navigator.userAgent);
export const isLinux = /Linux/.test(navigator.userAgent);

const macNames: Record<string, string> = { mod: "⌘", shift: "⇧", enter: "↵" };
const otherNames: Record<string, string> = { mod: "Ctrl", shift: "Shift", enter: "Enter" };

export function keyLabel(combo: string) {
  const names = isMac ? macNames : otherNames;
  return combo
    .split("+")
    .map((key) => names[key] ?? key.toUpperCase())
    .join(isMac ? "" : "+");
}

export function isComposing(event: KeyboardEvent) {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}
