import { describe, expect, it, vi } from "vitest";
import { cleanPassword, findPlan, planFor } from "./providers";

const servers = {
  imapHost: "mail.example.org",
  imapPort: 993,
  smtpHost: "mail.example.org",
  smtpPort: 465,
  username: "alex@example.org",
};

describe("planFor", () => {
  it("knows the servers of common providers", () => {
    const plan = planFor(" Alex@iCloud.com ");
    expect(plan).toMatchObject({ email: "Alex@iCloud.com", kind: "password", found: true });
    expect(plan.servers).toEqual({
      imapHost: "imap.mail.me.com",
      imapPort: 993,
      smtpHost: "smtp.mail.me.com",
      smtpPort: 587,
      username: "Alex@iCloud.com",
    });
    expect(plan.provider?.appPassword?.url).toMatch(/^https:\/\/account\.apple\.com/);
  });

  it("does not pretend to know other domains", () => {
    expect(planFor("alex@example.org")).toMatchObject({ kind: "password", found: false });
    expect(planFor("alex@example.org").servers.imapHost).toBe("");
  });

  it("sends Gmail to Google and turns away Outlook", () => {
    expect(planFor("alex@gmail.com").kind).toBe("google");
    expect(planFor("alex@googlemail.com").servers.imapHost).toBe("imap.gmail.com");
    expect(planFor("alex@hotmail.co.uk").kind).toBe("microsoft");
    expect(planFor("alex@outlook.com").kind).toBe("microsoft");
  });

  it("recognises who hosts a work domain", () => {
    expect(planFor("alex@example.org", ["aspmx.l.google.com"]).kind).toBe("google");
    expect(planFor("alex@example.org", ["example-org.mail.protection.outlook.com"]).kind).toBe(
      "microsoft",
    );
    expect(planFor("alex@example.org", ["in1-smtp.messagingengine.com"]).provider?.name).toBe(
      "Fastmail",
    );
    expect(planFor("alex@example.org", ["mx.notgoogle.com"]).found).toBe(false);
  });
});

describe("findPlan", () => {
  it("asks nobody about a provider it knows", async () => {
    const mailHosts = vi.fn();
    const findServers = vi.fn();
    await findPlan("alex@yahoo.com", { mailHosts, findServers });
    expect(mailHosts).not.toHaveBeenCalled();
    expect(findServers).not.toHaveBeenCalled();
  });

  it("uses servers it finds, even when the mail hosts can't be looked up", async () => {
    const mailHosts = vi.fn().mockRejectedValue(new Error("offline"));
    const findServers = vi.fn().mockResolvedValue(servers);
    const plan = await findPlan("alex@example.org", { mailHosts, findServers });
    expect(plan).toMatchObject({ found: true, servers });
    expect(findServers).toHaveBeenCalledWith("alex@example.org", []);
  });

  it("says so when nothing was found", async () => {
    const plan = await findPlan("alex@example.org", {
      mailHosts: async () => ["mx.example.net"],
      findServers: async () => null,
    });
    expect(plan.found).toBe(false);
  });
});

it("drops the spaces Google shows in app passwords, and nobody else's", () => {
  const gmail = planFor("alex@gmail.com").servers;
  expect(cleanPassword("abcd efgh ijkl mnop", gmail)).toBe("abcdefghijklmnop");
  expect(cleanPassword("correct horse", servers)).toBe("correct horse");
});
