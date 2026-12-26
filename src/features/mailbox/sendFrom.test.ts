import { beforeEach, expect, it, vi } from "vitest";
import { demoAccount } from "@/features/demo/demoData";
import { sendFrom, setSendFrom } from "./sendFrom";

const accounts = [demoAccount, { ...demoAccount, id: "work" }];

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
});

it("sends from the first account until another is chosen", () => {
  expect(sendFrom(accounts)).toBe("demo");
  setSendFrom("work");
  expect(sendFrom(accounts)).toBe("work");
});

it("falls back when the chosen account is gone", () => {
  setSendFrom("work");
  expect(sendFrom([demoAccount])).toBe("demo");
});
