import { describe, expect, it } from "vitest";
import { makeThread } from "@/test/fixtures";
import { idsByAccount, splitId, tagId, tagThread } from "./ids";

describe("account ids", () => {
  it("round-trips an id through its account", () => {
    expect(splitId(tagId("a1b2", "18c:9f"))).toEqual({ account: "a1b2", id: "18c:9f" });
  });

  it("groups ids by their account", () => {
    expect([...idsByAccount(["a:1", "b:2", "a:3"])]).toEqual([
      ["a", ["1", "3"]],
      ["b", ["2"]],
    ]);
  });

  it("tags a thread and its messages with the account", () => {
    const stored = makeThread({ id: "t1", account: "other" });
    const thread = tagThread("a1b2", stored);
    expect(thread.id).toBe("a1b2:t1");
    expect(thread.account).toBe("a1b2");
    expect(thread.messages[0].id).toBe(`a1b2:${stored.messages[0].id}`);
  });
});
