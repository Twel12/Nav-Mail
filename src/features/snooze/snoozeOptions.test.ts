import { describe, expect, it } from "vitest";
import { snoozeOptions } from "./snoozeOptions";

const at = (text: string) => new Date(text);
const options = (now: string) =>
  snoozeOptions(at(now)).map(({ label, until }) => [label, new Date(until).toString()]);

describe("snoozeOptions", () => {
  it("offers later today, tomorrow, the weekend and next week on a weekday morning", () => {
    expect(options("2026-12-16T09:40:00")).toEqual([
      ["Later today", at("2026-12-16T12:00:00").toString()],
      ["Tomorrow", at("2026-12-17T08:00:00").toString()],
      ["This weekend", at("2026-12-19T08:00:00").toString()],
      ["Next week", at("2026-12-21T08:00:00").toString()],
    ]);
  });

  it("skips later today in the evening", () => {
    expect(options("2026-12-16T21:30:00").map(([label]) => label)).toEqual([
      "Tomorrow",
      "This weekend",
      "Next week",
    ]);
  });

  it("skips this weekend from Friday on", () => {
    expect(options("2026-12-18T10:00:00").map(([label]) => label)).toEqual([
      "Later today",
      "Tomorrow",
      "Next week",
    ]);
  });

  it("goes to the following Monday when it is already Monday", () => {
    expect(options("2026-12-21T07:00:00").at(-1)).toEqual([
      "Next week",
      at("2026-12-28T08:00:00").toString(),
    ]);
  });
});
