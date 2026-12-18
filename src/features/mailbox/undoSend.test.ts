import { beforeEach, describe, expect, it, vi } from "vitest";
import { setUndoSendSeconds, undoSendSeconds } from "./undoSend";

describe("undoSendSeconds", () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });

  it("waits five seconds unless changed", () => {
    expect(undoSendSeconds()).toBe(5);
  });

  it("remembers the chosen delay, including off", () => {
    setUndoSendSeconds(20);
    expect(undoSendSeconds()).toBe(20);
    setUndoSendSeconds(0);
    expect(undoSendSeconds()).toBe(0);
  });

  it("ignores a value it does not offer", () => {
    localStorage.setItem("undoSendSeconds", "7");
    expect(undoSendSeconds()).toBe(5);
  });
});
