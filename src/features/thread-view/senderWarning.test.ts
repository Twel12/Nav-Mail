import { describe, expect, it } from "vitest";
import type { Message } from "@/types/mail";
import { senderWarning } from "./senderWarning";

function message(name: string, email: string, unverified?: boolean): Message {
  return {
    id: "m1",
    from: { name, email },
    to: [],
    cc: [],
    bcc: [],
    replyTo: [],
    date: 0,
    snippet: "",
    hasAttachments: false,
    body: { text: "Hi", html: null, attachments: [], unverified },
  };
}

describe("senderWarning", () => {
  it("warns when the server's sender check failed", () => {
    expect(senderWarning(message("PayPal", "service@paypal.com", true))).toContain(
      "couldn't confirm this was sent by service@paypal.com",
    );
  });

  it("warns when the name shows a different address", () => {
    expect(senderWarning(message("support@paypal.com", "x@evil.io"))).toBe(
      "The name shows support@paypal.com, but this was sent from x@evil.io.",
    );
  });

  it("stays quiet for ordinary senders", () => {
    expect(senderWarning(message("Maya Chen", "maya@example.com"))).toBeNull();
    expect(senderWarning(message("Maya@Example.com", "maya@example.com"))).toBeNull();
  });
});
