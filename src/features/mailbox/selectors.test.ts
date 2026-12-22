import { describe, expect, it } from "vitest";
import { account, leo, makeMessage, makeThread, maya } from "@/test/fixtures";
import type { View } from "@/types/mail";
import {
  contacts,
  correspondent,
  groupByDate,
  hasAttachments,
  isDraftOnly,
  lastMessage,
  latestDraft,
  neighbor,
  rangeIds,
  recipientSuggestions,
  senders,
  threadsInView,
  unreadCount,
} from "./selectors";

const inbox: View = {
  id: "inbox",
  name: "Inbox",
  icon: null,
  matches: (t) => t.folder === "inbox",
};

describe("correspondent", () => {
  it("is the latest sender other than you", () => {
    const thread = makeThread({
      messages: [
        makeMessage({ from: leo }),
        makeMessage({ from: maya }),
        makeMessage({ from: account }),
      ],
    });
    expect(correspondent(thread, account.email)).toBe(maya);
  });

  it("is missing when only you wrote", () => {
    const thread = makeThread({ messages: [makeMessage({ from: account, to: [maya] })] });
    expect(correspondent(thread, "ALEX@example.com")).toBeUndefined();
  });
});

describe("contacts", () => {
  it("lists everyone but you, most frequent first", () => {
    const threads = [
      makeThread({ messages: [makeMessage({ from: leo, cc: [maya] })] }),
      makeThread({ messages: [makeMessage({ from: maya })] }),
    ];
    expect(contacts(threads, [account.email])).toEqual([maya, leo]);
  });

  it("leaves out every one of your accounts", () => {
    const work = { name: "Alex at work", email: "alex@work.example.com" };
    const threads = [makeThread({ messages: [makeMessage({ from: work, cc: [maya] })] })];
    expect(contacts(threads, [account.email, work.email])).toEqual([maya]);
  });

  it("prefers a real name over a bare address", () => {
    const bare = { name: "maya@example.com", email: "MAYA@example.com" };
    const threads = [makeThread({ messages: [makeMessage({ from: bare }), makeMessage()] })];
    expect(contacts(threads, [account.email])).toEqual([maya]);
  });
});

describe("hasAttachments", () => {
  it("is true when any message has an attachment", () => {
    const plain = makeMessage();
    expect(hasAttachments(makeThread({ messages: [plain] }))).toBe(false);
    expect(
      hasAttachments(makeThread({ messages: [plain, makeMessage({ hasAttachments: true })] })),
    ).toBe(true);
  });
});

describe("threadsInView", () => {
  it("filters by view and sorts newest first", () => {
    const old = makeThread({ messages: [makeMessage({ date: 1 })] });
    const recent = makeThread({ messages: [makeMessage({ date: 2 })] });
    const archived = makeThread({ folder: "archive" });
    expect(threadsInView([old, archived, recent], inbox)).toEqual([recent, old]);
  });
});

describe("unreadCount", () => {
  it("counts unread threads in the view", () => {
    const threads = [
      makeThread({ unread: true }),
      makeThread({ unread: false }),
      makeThread({ unread: true, folder: "archive" }),
    ];
    expect(unreadCount(threads, inbox)).toBe(1);
  });
});

describe("groupByDate", () => {
  it("keeps groups in list order", () => {
    const today = makeThread({ messages: [makeMessage({ date: Date.now() })] });
    const older = makeThread({ messages: [makeMessage({ date: 0 })] });
    expect(groupByDate([today, older]).map(([group]) => group)).toEqual(["Today", "Older"]);
  });
});

describe("neighbor", () => {
  const [a, b, c] = [makeThread(), makeThread(), makeThread()];

  it("prefers the next thread", () => {
    expect(neighbor([a, b, c], b.id)).toBe(c);
  });

  it("falls back to the previous thread at the end", () => {
    expect(neighbor([a, b, c], c.id)).toBe(b);
  });

  it("has no neighbor for a thread that is no longer in the list", () => {
    expect(neighbor([a, b], c.id)).toBeUndefined();
  });

  it("returns undefined for the only thread", () => {
    expect(neighbor([a], a.id)).toBeUndefined();
  });

  it("skips threads that are leaving too", () => {
    const d = makeThread();
    expect(neighbor([a, b, c, d], b.id, new Set([b.id, c.id]))).toBe(d);
    expect(neighbor([a, b, c], b.id, new Set([b.id, c.id]))).toBe(a);
  });
});

describe("rangeIds", () => {
  const [a, b, c, d] = [makeThread(), makeThread(), makeThread(), makeThread()];

  it("covers both ends in either direction", () => {
    expect(rangeIds([a, b, c, d], b.id, d.id)).toEqual([b.id, c.id, d.id]);
    expect(rangeIds([a, b, c, d], c.id, a.id)).toEqual([a.id, b.id, c.id]);
  });

  it("falls back to the clicked thread when the anchor is gone", () => {
    expect(rangeIds([a, b], "missing", b.id)).toEqual([b.id]);
  });
});

describe("senders", () => {
  it("shows the full name for a single sender", () => {
    expect(senders(makeThread(), account.email)).toBe("Maya Chen");
  });

  it("lists unique first names and calls the account Me", () => {
    const thread = makeThread({
      messages: [
        makeMessage({ from: maya }),
        makeMessage({ from: account }),
        makeMessage({ from: leo }),
        makeMessage({ from: maya }),
      ],
    });
    expect(senders(thread, account.email)).toBe("Maya, Me, Leo");
  });
});

describe("drafts", () => {
  const sent = makeMessage({ from: maya });
  const draft = makeMessage({ from: account, draft: true });

  it("treats the last sent message as the last message", () => {
    const thread = makeThread({ messages: [sent, draft] });
    expect(lastMessage(thread)).toBe(sent);
    expect(latestDraft(thread)).toBe(draft);
    expect(isDraftOnly(thread)).toBe(false);
  });

  it("falls back to the draft when nothing was sent yet", () => {
    const thread = makeThread({ messages: [draft] });
    expect(lastMessage(thread)).toBe(draft);
    expect(isDraftOnly(thread)).toBe(true);
  });

  it("leaves drafts out of the senders", () => {
    expect(senders(makeThread({ messages: [sent, draft] }), account.email)).toBe("Maya Chen");
    expect(senders(makeThread({ messages: [draft] }), account.email)).toBe("");
  });
});

describe("recipientSuggestions", () => {
  const people = [maya, leo, { name: "Ana Souza", email: "ana@studio.com" }];

  it("matches the start of a name, a word in it, or the email", () => {
    expect(recipientSuggestions(people, "chen")).toEqual([maya]);
    expect(recipientSuggestions(people, "maya c")).toEqual([maya]);
    expect(recipientSuggestions(people, "leo@")).toEqual([leo]);
    expect(recipientSuggestions(people, "hen")).toEqual([]);
    expect(recipientSuggestions(people, "studio")).toEqual([]);
  });

  it("only looks at the address being typed and skips ones already added", () => {
    expect(recipientSuggestions(people, "Maya Chen <maya@example.com>, a")).toEqual([people[2]]);
    expect(recipientSuggestions(people, "maya@example.com, ")).toEqual([]);
  });
});
