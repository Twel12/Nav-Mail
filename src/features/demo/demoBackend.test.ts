import { describe, expect, it } from "vitest";
import { account, makeThread, maya } from "@/test/fixtures";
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
    await backend.modifyThreads([thread.id], { folder: "archive" });
    const [saved] = await backend.listThreads();
    expect(saved.folder).toBe("archive");
  });

  it("adds sent mail to the list", async () => {
    const backend = createDemoBackend([]);
    const sent = await backend.send("demo", { ...draft, to: "sam@example.com" });
    expect(await backend.listThreads()).toEqual([sent]);
  });

  it("appends replies to the thread", async () => {
    const thread = makeThread();
    const backend = createDemoBackend([thread]);
    const replied = (await backend.send(
      "demo",
      { ...draft, to: "Maya Chen <maya@example.com>" },
      thread.id,
    ))!;
    const reply = replied.messages.at(-1)!;
    expect(replied.messages).toHaveLength(2);
    expect(reply.body?.text).toBe("Thanks!");
    expect(reply.to).toEqual([maya]);
    expect(reply.from).toEqual(demoAccount);
  });
});

describe("demo drafts", () => {
  it("keeps a new draft in its own thread until it is sent", async () => {
    const backend = createDemoBackend([]);
    const id = await backend.saveDraft("demo", { ...draft, to: "sam@example.com" });
    expect(await backend.saveDraft("demo", { ...draft, subject: "Hello" }, undefined, id)).toBe(id);
    const [thread] = await backend.listThreads();
    expect(thread.subject).toBe("Hello");
    expect(thread.messages).toHaveLength(1);
    expect((await backend.openDraft(thread.messages[0].id)).subject).toBe("Hello");
    const sent = (await backend.send("demo", { ...draft, to: "sam@example.com" }, undefined, id))!;
    const threads = await backend.listThreads();
    expect(threads).toHaveLength(1);
    expect(sent.id).toBe(thread.id);
    expect(threads[0].messages[0].draft).toBeUndefined();
  });

  it("replaces a reply draft in place and deletes it", async () => {
    const thread = makeThread();
    const backend = createDemoBackend([thread]);
    const id = await backend.saveDraft("demo", { ...draft, to: account.email }, thread.id);
    await backend.saveDraft("demo", { ...draft, body: "Later" }, thread.id, id);
    const [saved] = await backend.listThreads();
    expect(saved.messages.map((m) => m.draft ?? false)).toEqual([false, true]);
    expect(saved.messages[1].snippet).toBe("Later");
    await backend.deleteDraft(id);
    expect((await backend.listThreads())[0].messages).toHaveLength(1);
  });
});
