import type { KeyboardEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

async function keyLabelOn(userAgent: string) {
  vi.stubGlobal("navigator", { userAgent });
  vi.resetModules();
  return (await import("./keys")).keyLabel;
}

afterEach(() => vi.unstubAllGlobals());

describe("keyLabel", () => {
  it.each([
    ["mod+k", "⌘K"],
    ["mod+,", "⌘,"],
    ["mod+enter", "⌘↵"],
    ["shift+u", "⇧U"],
    ["enter", "↵"],
  ])("shows %s as %s on macOS", async (combo, label) => {
    const keyLabel = await keyLabelOn("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)");
    expect(keyLabel(combo)).toBe(label);
  });

  it.each([
    ["mod+k", "Ctrl+K"],
    ["mod+,", "Ctrl+,"],
    ["mod+enter", "Ctrl+Enter"],
    ["shift+u", "Shift+U"],
    ["enter", "Enter"],
  ])("shows %s as %s on Windows and Linux", async (combo, label) => {
    const keyLabel = await keyLabelOn("Mozilla/5.0 (X11; Linux x86_64)");
    expect(keyLabel(combo)).toBe(label);
  });
});

describe("isComposing", () => {
  const press = (isComposing: boolean, keyCode: number) =>
    ({ nativeEvent: { isComposing }, keyCode }) as unknown as KeyboardEvent;

  it("is true while an input method is composing, including WebKit's confirming Enter", async () => {
    const { isComposing } = await import("./keys");
    expect(isComposing(press(true, 13))).toBe(true);
    expect(isComposing(press(false, 229))).toBe(true);
    expect(isComposing(press(false, 13))).toBe(false);
  });
});
