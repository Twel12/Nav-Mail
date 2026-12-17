import { describe, expect, it } from "vitest";
import { emailDocument, hasRemoteContent, isExternalLink } from "./emailHtml";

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
