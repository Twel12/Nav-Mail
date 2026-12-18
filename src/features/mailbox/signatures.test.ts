import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeMessage } from "@/test/fixtures";
import type { Draft } from "@/types/mail";
import { forwardBody, forwardHtml } from "./replies";
import { setSignature, signatureFor, signed, unsigned } from "./signatures";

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

  it("keeps one signature per account", () => {
    expect(signatureFor("a")).toBe("");
    setSignature("a", "Alex");
    setSignature("b", "Alex Morgan\nDesigner");
    expect(signatureFor("a")).toBe("Alex");
    expect(signatureFor("b")).toBe("Alex Morgan\nDesigner");
  });

  it("adds the signature after the message", () => {
    const result = signed(draft, "Alex <Morgan>\nDesigner\n");
    expect(result.body).toBe("See you soon\n\nAlex <Morgan>\nDesigner");
    expect(result.html).toBe("<p>See you soon</p><br><div>Alex &lt;Morgan&gt;<br>Designer</div>");
  });

  it("leaves the message alone without a signature", () => {
    expect(signed(draft, "  ")).toBe(draft);
  });

  it("signs a message with no text yet", () => {
    expect(signed({ ...draft, body: "", html: "" }, "Alex")).toMatchObject({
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
    const result = signed(forward, "Alex");
    expect(result.body.startsWith("FYI\n\nAlex\n\n---------- Forwarded message")).toBe(true);
    expect(
      result.html.startsWith("<p>FYI</p><br><div>Alex</div><br><div>---------- Forwarded"),
    ).toBe(true);
  });

  it("puts the signature above a forward without a note", () => {
    const original = makeMessage();
    const body = forwardBody("", original, "Plans");
    expect(signed({ ...draft, body }, "Alex").body).toBe(`Alex\n\n${body}`);
  });

  it("takes the signature back out for editing", () => {
    const original = makeMessage();
    const forward = {
      ...draft,
      body: forwardBody("FYI", original, "Plans"),
      html: forwardHtml("<p>FYI</p>", original, "Plans"),
    };
    for (const message of [draft, forward, { ...draft, body: "", html: "" }]) {
      expect(unsigned(signed(message, "Alex\nDesigner"), "Alex\nDesigner")).toEqual(message);
    }
    expect(unsigned(draft, "Alex")).toEqual(draft);
  });
});
