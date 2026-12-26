import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeMessage } from "@/test/fixtures";
import type { Draft } from "@/types/mail";
import { forwardBody, forwardHtml } from "./replies";
import {
  followGmailSignature,
  moveSignature,
  ownSignature,
  setGmailSignature,
  setSignature,
  signatureFor,
  signed,
  unsigned,
} from "./signatures";

function own(text: string) {
  setSignature("me", text);
  return signatureFor("me");
}

const draft: Draft = {
  to: "maya@example.com",
  cc: "",
  bcc: "",
  subject: "Hi",
  body: "See you soon",
  html: "<p>See you soon</p>",
  attachments: [],
};

describe("signatures", () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });

  it("follows an account that is connected another way", () => {
    setSignature("old", "Alex");
    moveSignature("old", "new");
    moveSignature("never set", "other");
    expect(ownSignature("new")).toBe("Alex");
    expect(ownSignature("other")).toBeUndefined();
  });

  it("keeps one signature per account", () => {
    expect(signatureFor("a")).toEqual({ text: "", html: "" });
    setSignature("a", "Alex");
    setSignature("b", "Alex Morgan\nDesigner");
    expect(signatureFor("a").text).toBe("Alex");
    expect(signatureFor("b").text).toBe("Alex Morgan\nDesigner");
  });

  it("follows the Gmail signature until you write your own", () => {
    setGmailSignature("a", {
      text: "Alex Morgan\nDesigner",
      html: "Alex Morgan<br><b>Designer</b>",
    });
    expect(signatureFor("a")).toEqual({
      text: "Alex Morgan\nDesigner",
      html: "<div>Alex Morgan<br><b>Designer</b></div>",
    });
    setSignature("a", "Alex");
    expect(signatureFor("a").text).toBe("Alex");
    followGmailSignature("a");
    expect(ownSignature("a")).toBeUndefined();
    expect(signatureFor("a").text).toBe("Alex Morgan\nDesigner");
  });

  it("keeps having no signature when you clear your own", () => {
    setGmailSignature("a", { text: "Alex Morgan", html: "Alex Morgan" });
    setSignature("a", "");
    expect(signatureFor("a").text).toBe("");
  });

  it("adds the signature after the message", () => {
    const result = signed(draft, own("Alex <Morgan>\nDesigner\n"));
    expect(result.body).toBe("See you soon\n\nAlex <Morgan>\nDesigner");
    expect(result.html).toBe("<p>See you soon</p><br><div>Alex &lt;Morgan&gt;<br>Designer</div>");
  });

  it("leaves the message alone without a signature", () => {
    expect(signed(draft, own("  "))).toBe(draft);
  });

  it("signs a message with no text yet", () => {
    expect(signed({ ...draft, body: "", html: "" }, own("Alex"))).toMatchObject({
      body: "Alex",
      html: "",
    });
  });

  it("puts the signature above a forwarded message", () => {
    const original = makeMessage();
    const forward = {
      ...draft,
      body: forwardBody("FYI", original, "Plans"),
      html: forwardHtml("<p>FYI</p>", original, "Plans"),
    };
    const result = signed(forward, own("Alex"));
    expect(result.body.startsWith("FYI\n\nAlex\n\n---------- Forwarded message")).toBe(true);
    expect(
      result.html.startsWith("<p>FYI</p><br><div>Alex</div><br><div>---------- Forwarded"),
    ).toBe(true);
  });

  it("sends the Gmail signature with its formatting", () => {
    setGmailSignature("a", { text: "Alex", html: '<a href="https://example.com">Alex</a>' });
    expect(signed(draft, signatureFor("a"))).toMatchObject({
      body: "See you soon\n\nAlex",
      html: '<p>See you soon</p><br><div><a href="https://example.com">Alex</a></div>',
    });
  });

  it("sends a Gmail signature that is only a logo", () => {
    const logo = '<img src="https://example.com/logo.png">';
    setGmailSignature("a", { text: "", html: logo });
    const result = signed(draft, signatureFor("a"));
    expect(result).toMatchObject({
      body: "See you soon",
      html: `<p>See you soon</p><br><div>${logo}</div>`,
    });
    expect(unsigned(result, signatureFor("a"))).toEqual(draft);
  });

  it("has no signature when Gmail's is empty", () => {
    setGmailSignature("a", { text: "", html: "" });
    expect(signatureFor("a")).toEqual({ text: "", html: "" });
  });

  it("puts the signature above a forward without a note", () => {
    const original = makeMessage();
    const body = forwardBody("", original, "Plans");
    expect(signed({ ...draft, body }, own("Alex")).body).toBe(`Alex\n\n${body}`);
  });

  it("takes the signature back out for editing", () => {
    const original = makeMessage();
    const forward = {
      ...draft,
      body: forwardBody("FYI", original, "Plans"),
      html: forwardHtml("<p>FYI</p>", original, "Plans"),
    };
    for (const message of [draft, forward, { ...draft, body: "", html: "" }]) {
      expect(unsigned(signed(message, own("Alex\nDesigner")), signatureFor("me"))).toEqual(message);
    }
    expect(unsigned(draft, own("Alex"))).toEqual(draft);
  });
});
