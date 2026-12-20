import { describe, expect, it } from "vitest";
import { parseMailto } from "./mailto";

describe("parseMailto", () => {
  it("reads the recipient, subject and body", () => {
    expect(
      parseMailto("mailto:maya@example.com?subject=Lunch%20plans&body=Hi%20Maya%2C%0D%0ASee%20you"),
    ).toEqual({
      to: [{ name: "maya@example.com", email: "maya@example.com" }],
      cc: [],
      bcc: [],
      subject: "Lunch plans",
      text: "Hi Maya,\nSee you",
      attachments: [],
    });
  });

  it("merges every address field", () => {
    const draft = parseMailto(
      "MAILTO:a@example.com,b@example.com?to=c@example.com&CC=d@example.com&bcc=e@example.com",
    );
    expect(draft.to.map((p) => p.email)).toEqual([
      "a@example.com",
      "b@example.com",
      "c@example.com",
    ]);
    expect(draft.cc.map((p) => p.email)).toEqual(["d@example.com"]);
    expect(draft.bcc.map((p) => p.email)).toEqual(["e@example.com"]);
  });

  it("keeps plus signs and tolerates broken escapes", () => {
    const draft = parseMailto("mailto:alex+news@example.com?subject=100%&body=1+1");
    expect(draft.to[0].email).toBe("alex+news@example.com");
    expect(draft.subject).toBe("100%");
    expect(draft.text).toBe("1+1");
  });

  it("opens an empty message for a bare mailto", () => {
    expect(parseMailto("mailto:").to).toEqual([]);
  });
});
