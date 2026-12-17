import { describe, expect, it } from "vitest";
import { account, leo, makeMessage, makeThread, maya } from "@/test/fixtures";
import {
  canReplyAll,
  forwardBody,
  forwardedText,
  forwardHtml,
  replyFields,
  savedFields,
} from "./replies";

const sam = { name: "Sam", email: "sam@example.com" };

describe("replyFields", () => {
  it("replies to the sender of the last message", () => {
    const thread = makeThread({
      subject: "Plans",
      messages: [
        makeMessage({ from: account, to: [maya] }),
        makeMessage({ from: maya, cc: [leo] }),
      ],
    });
    expect(replyFields(thread, account, "reply")).toEqual({
      to: "Maya Chen <maya@example.com>",
      cc: "",
      bcc: "",
      subject: "Re: Plans",
    });
  });

  it("honours Reply-To", () => {
    const thread = makeThread({ messages: [makeMessage({ replyTo: [sam] })] });
    expect(replyFields(thread, account, "reply").to).toBe("Sam <sam@example.com>");
  });

  it("keeps the original recipients when the last message is yours", () => {
    const thread = makeThread({
      messages: [makeMessage({ from: account, to: [maya], cc: [leo] })],
    });
    expect(replyFields(thread, account, "reply")).toMatchObject({
      to: "Maya Chen <maya@example.com>",
      cc: "",
    });
    expect(replyFields(thread, account, "replyAll").cc).toBe("Leo Okafor <leo@example.com>");
  });

  it("copies everyone else on reply all, without you or duplicates", () => {
    const thread = makeThread({
      messages: [
        makeMessage({
          from: maya,
          to: [{ ...account, email: "ALEX@example.com" }, leo],
          cc: [leo, sam, maya],
        }),
      ],
    });
    expect(replyFields(thread, account, "replyAll")).toMatchObject({
      to: "Maya Chen <maya@example.com>",
      cc: "Leo Okafor <leo@example.com>, Sam <sam@example.com>",
    });
  });

  it("starts a forward with no recipients", () => {
    const thread = makeThread({ subject: "Plans" });
    expect(replyFields(thread, account, "forward")).toEqual({
      to: "",
      cc: "",
      bcc: "",
      subject: "Fwd: Plans",
    });
  });

  it("does not stack prefixes", () => {
    expect(replyFields(makeThread({ subject: "RE: Plans" }), account, "reply").subject).toBe(
      "RE: Plans",
    );
    expect(replyFields(makeThread({ subject: "Fwd: Plans" }), account, "forward").subject).toBe(
      "Fwd: Plans",
    );
  });
});

describe("canReplyAll", () => {
  it("is only offered when someone else would be copied", () => {
    expect(canReplyAll(makeThread(), account)).toBe(false);
    expect(canReplyAll(makeThread({ messages: [makeMessage({ cc: [leo] })] }), account)).toBe(true);
  });
});

describe("forwardedText", () => {
  it("adds a header with the original sender, recipients and text", () => {
    const text = forwardedText(
      makeMessage({ cc: [leo], body: { text: "See attached", html: null, attachments: [] } }),
      "Plans",
    );
    expect(text).toContain(
      "---------- Forwarded message ---------\nFrom: Maya Chen <maya@example.com>",
    );
    expect(text).toContain("Subject: Plans\nTo: Alex Morgan <alex@example.com>\nCc: Leo Okafor");
    expect(text.endsWith("\n\nSee attached")).toBe(true);
  });

  it("falls back to the HTML part as text", () => {
    const message = makeMessage({
      body: { text: null, html: "<p>Hi</p><p>there</p>", attachments: [] },
    });
    expect(forwardedText(message, "Plans").endsWith("\n\nHi\nthere")).toBe(true);
  });
});

describe("forwardBody", () => {
  it("puts your note above the forwarded message", () => {
    const message = makeMessage();
    expect(forwardBody("FYI", message, "Plans")).toBe(`FYI\n\n${forwardedText(message, "Plans")}`);
    expect(forwardBody("", message, "Plans")).toBe(forwardedText(message, "Plans"));
  });
});

describe("forwardHtml", () => {
  it("keeps the original HTML under an escaped header", () => {
    const message = makeMessage({
      from: { name: "Maya <Chen>", email: "maya@example.com" },
      body: { text: "Hi", html: "<p>Hi</p>", attachments: [] },
    });
    const html = forwardHtml("<div>FYI</div>", message, "Plans");
    expect(
      html.startsWith("<div>FYI</div><br><div>---------- Forwarded message ---------<br>"),
    ).toBe(true);
    expect(html).toContain("&quot;Maya &lt;Chen&gt;&quot;");
    expect(html.endsWith("<br><p>Hi</p>")).toBe(true);
  });

  it("escapes plain text originals", () => {
    const message = makeMessage({ body: { text: "a < b", html: null, attachments: [] } });
    expect(forwardHtml("", message, "Plans")).toContain(
      '<div style="white-space:pre-wrap">a &lt; b</div>',
    );
  });
});

describe("savedFields", () => {
  it("formats the saved recipients", () => {
    const saved = {
      id: "r1",
      to: [maya],
      cc: [{ name: "Chen, Leo", email: "leo@example.com" }],
      bcc: [],
      subject: "Re: Plans",
      text: "",
      attachments: [],
    };
    expect(savedFields(saved)).toEqual({
      to: "Maya Chen <maya@example.com>",
      cc: '"Chen, Leo" <leo@example.com>',
      bcc: "",
      subject: "Re: Plans",
    });
  });
});
