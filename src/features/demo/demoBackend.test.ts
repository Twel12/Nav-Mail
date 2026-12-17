import { describe, expect, it } from "vitest";
import { makeThread, maya } from "@/test/fixtures";
import { createDemoBackend } from "./demoBackend";
import { demoAccount } from "./demoData";

describe("createDemoBackend", () => {
  it("remembers changes between calls", async () => {
    const thread = makeThread();
    const backend = createDemoBackend([thread]);
    await backend.modifyThread(thread.id, { folder: "archive" });
    const [saved] = await backend.listThreads();
    expect(saved.folder).toBe("archive");
  });

  it("adds sent mail to the list", async () => {
    const backend = createDemoBackend([]);
    const sent = await backend.send({ to: "sam@example.com", subject: "Hi", body: "Hey" });
    expect(await backend.listThreads()).toEqual([sent]);
  });

  it("appends replies addressed to the other person", async () => {
    const thread = makeThread();
    const backend = createDemoBackend([thread]);
    const replied = await backend.reply(thread.id, "Thanks!");
    const reply = replied.messages.at(-1)!;
    expect(reply.body?.text).toBe("Thanks!");
    expect(reply.to).toEqual([maya]);
    expect(reply.from).toEqual(demoAccount);
  });
});
