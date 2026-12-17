import { describe, expect, it } from "vitest";
import { makeThread, maya } from "@/test/fixtures";
import { createDemoBackend } from "./demoBackend";
import { demoAccount } from "./demoData";

const draft = {
  to: "",
  cc: "",
  bcc: "",
  subject: "Hi",
  body: "Thanks!",
  html: "",
  attachments: [],
};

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
    const sent = await backend.send({ ...draft, to: "sam@example.com" });
    expect(await backend.listThreads()).toEqual([sent]);
  });

  it("appends replies to the thread", async () => {
    const thread = makeThread();
    const backend = createDemoBackend([thread]);
    const replied = await backend.send({ ...draft, to: "Maya Chen <maya@example.com>" }, thread.id);
    const reply = replied.messages.at(-1)!;
    expect(replied.messages).toHaveLength(2);
    expect(reply.body?.text).toBe("Thanks!");
    expect(reply.to).toEqual([maya]);
    expect(reply.from).toEqual(demoAccount);
  });
});
