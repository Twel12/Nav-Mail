import { describe, expect, it } from "vitest";
import {
  emailDocument,
  hasOwnColors,
  hasRemoteContent,
  htmlToText,
  isExternalLink,
  misleadingHost,
} from "./emailHtml";

describe("hasRemoteContent", () => {
  it.each([
    '<img src="https://t.example.com/p.gif">',
    "<img src=http://example.com/a.png>",
    '<td background="//cdn.example.com/bg.jpg">',
    "<div style=\"background: url('https://example.com/x.png')\">",
    '<img srcset="https://example.com/a.png 2x">',
  ])("detects %s", (html) => {
    expect(hasRemoteContent(html)).toBe(true);
  });

  it("ignores inline and attached images", () => {
    expect(hasRemoteContent('<img src="data:image/png;base64,AAA"><img src="cid:logo">')).toBe(
      false,
    );
  });
});

describe("hasOwnColors", () => {
  it.each([
    "<style>p { margin: 0 }</style><p>Hi</p>",
    '<table bgcolor="#f4f4f4"><tr><td>Hi</td></tr></table>',
    '<div style="color:rgb(34,34,34)">Hi</div>',
    '<font color="red">Hi</font>',
    '<td style="background-color: #fff">Hi</td>',
  ])("detects %s", (html) => {
    expect(hasOwnColors(html)).toBe(true);
  });

  it("ignores plain mail and colour words in the text", () => {
    expect(hasOwnColors('<div dir="ltr">My favourite color: blue</div>')).toBe(false);
    expect(
      hasOwnColors(
        '<blockquote class="gmail_quote" style="margin:0 0 0 .8ex;border-left:1px solid #ccc">Hi</blockquote>',
      ),
    ).toBe(false);
  });
});

describe("emailDocument", () => {
  it("follows the dark theme only when asked", () => {
    expect(emailDocument("<p>Hi</p>", false, "dark")).toContain("color-scheme: dark");
    expect(emailDocument("<p>Hi</p>", false)).not.toContain("color-scheme: dark");
  });

  it("inverts mail with its own colours and turns images back", () => {
    const doc = emailDocument("<p>Hi</p>", false, "inverted");
    expect(doc).toContain("body { filter: invert(1) hue-rotate(180deg) contrast(0.8); }");
    expect(doc).toContain("filter: contrast(1.25) hue-rotate(180deg) invert(1);");
  });

  it("blocks remote loads by default", () => {
    const doc = emailDocument("<p>Hi</p>", false);
    expect(doc).toContain("default-src 'none'; img-src data: cid:;");
    expect(doc).not.toContain("https:");
  });

  it("allows remote images when asked", () => {
    expect(emailDocument("<p>Hi</p>", true)).toContain("img-src data: cid: https: http:");
  });

  it("puts the policy before the email content", () => {
    const doc = emailDocument('<meta http-equiv="refresh" content="0;url=https://evil">', false);
    expect(doc.indexOf("Content-Security-Policy")).toBeLessThan(doc.indexOf("refresh"));
  });
});

describe("isExternalLink", () => {
  it("allows web and mail links only", () => {
    expect(isExternalLink("https://example.com")).toBe(true);
    expect(isExternalLink("mailto:a@example.com")).toBe(true);
    expect(isExternalLink("javascript:alert(1)")).toBe(false);
    expect(isExternalLink("file:///etc/passwd")).toBe(false);
  });
});

describe("misleadingHost", () => {
  it("returns where a link really goes when its text names another site", () => {
    expect(misleadingHost("paypal.com", "https://paypal.com.evil.io/login")).toBe(
      "paypal.com.evil.io",
    );
    expect(misleadingHost("https://www.bank.com/sign-in", "http://203.0.113.9/")).toBe(
      "203.0.113.9",
    );
    expect(misleadingHost("apple.com", "https://аpple.com")).toBe("xn--pple-43d.com");
  });

  it("trusts links that go where they say", () => {
    expect(misleadingHost("www.example.com", "https://example.com/a")).toBeNull();
    expect(misleadingHost("example.com/docs", "https://docs.example.com/x")).toBeNull();
    expect(misleadingHost("Read more", "https://evil.io")).toBeNull();
    expect(misleadingHost("support@acme.com", "mailto:support@acme.com")).toBeNull();
  });
});

describe("htmlToText", () => {
  it("keeps paragraphs and line breaks but drops markup", () => {
    const html = `<html><head><style>p { color: red }</style></head><body>
      <h1>Issue   214</h1>
      <p>Line one<br>line <b>two</b></p>
      <p>Read &amp; share&nbsp;&#8212; it&rsquo;s free&#x21;</p>
    </body></html>`;
    expect(htmlToText(html)).toBe("Issue 214\nLine one\nline two\nRead & share — it’s free!");
  });

  it("leaves unknown entities alone", () => {
    expect(htmlToText("a &bogus; b")).toBe("a &bogus; b");
  });
});
