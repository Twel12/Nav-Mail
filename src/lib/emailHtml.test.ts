import { describe, expect, it } from "vitest";
import { emailDocument, hasRemoteContent, htmlToText, isExternalLink } from "./emailHtml";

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

describe("emailDocument", () => {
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
