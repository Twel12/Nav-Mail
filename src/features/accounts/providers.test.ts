import { describe, expect, it } from "vitest";
import { setupFor } from "./providers";

describe("setupFor", () => {
  it("knows the servers of common providers", () => {
    const setup = setupFor(" Alex@iCloud.com ");
    expect(setup.servers).toEqual({
      imapHost: "imap.mail.me.com",
      imapPort: 993,
      smtpHost: "smtp.mail.me.com",
      smtpPort: 587,
      username: "Alex@iCloud.com",
    });
    expect(setup.hint).toBe("Use an app password from your iCloud account settings.");
  });

  it("guesses servers from the domain otherwise", () => {
    const setup = setupFor("alex@example.org");
    expect(setup.servers.imapHost).toBe("imap.example.org");
    expect(setup.servers.smtpHost).toBe("smtp.example.org");
    expect(setup.hint).toBeUndefined();
    expect(setup.unsupported).toBe(false);
  });

  it("leaves hosts empty until there is a domain", () => {
    expect(setupFor("alex").servers.imapHost).toBe("");
  });

  it("turns away Outlook and points Gmail to Google sign-in", () => {
    expect(setupFor("alex@hotmail.co.uk").unsupported).toBe(true);
    expect(setupFor("alex@outlook.com").unsupported).toBe(true);
    expect(setupFor("alex@gmail.com")).toMatchObject({ unsupported: false });
    expect(setupFor("alex@gmail.com").hint).toMatch(/Google sign-in/);
  });
});
