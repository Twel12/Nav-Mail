import type { Servers } from "@/types/mail";
import type { AccountSetup } from "./session";

export interface AppPassword {
  before?: string;
  page: string;
  url: string;
  path?: string;
  note?: string;
}

export interface Provider {
  name: string;
  domains: string[];
  mailHosts?: string[];
  imap: string;
  smtp: string;
  smtpPort: number;
  appPassword?: AppPassword;
}

const GMAIL_IMAP = "imap.gmail.com";

const GMAIL: Provider = {
  name: "Gmail",
  domains: ["gmail.com", "googlemail.com"],
  mailHosts: ["google.com", "googlemail.com"],
  imap: GMAIL_IMAP,
  smtp: "smtp.gmail.com",
  smtpPort: 587,
  appPassword: {
    before: "Turn on 2-Step Verification for your Google account, if it's off.",
    page: "Google's app passwords page",
    url: "https://myaccount.google.com/apppasswords",
    note: "Categories, blocking and Gmail signatures only work with Google sign-in.",
  },
};

const PROVIDERS: Provider[] = [
  GMAIL,
  {
    name: "iCloud",
    domains: ["icloud.com", "me.com", "mac.com"],
    imap: "imap.mail.me.com",
    smtp: "smtp.mail.me.com",
    smtpPort: 587,
    appPassword: {
      page: "your Apple account",
      url: "https://account.apple.com",
      path: "Go to Sign-In and Security, then App-Specific Passwords.",
    },
  },
  {
    name: "Yahoo",
    domains: ["yahoo.com", "ymail.com", "rocketmail.com"],
    imap: "imap.mail.yahoo.com",
    smtp: "smtp.mail.yahoo.com",
    smtpPort: 465,
    appPassword: {
      page: "Yahoo account security",
      url: "https://login.yahoo.com/account/security",
      path: "Find app passwords.",
    },
  },
  {
    name: "AOL",
    domains: ["aol.com"],
    imap: "imap.aol.com",
    smtp: "smtp.aol.com",
    smtpPort: 465,
    appPassword: {
      page: "AOL account security",
      url: "https://login.aol.com/account/security",
      path: "Find app passwords.",
    },
  },
  {
    name: "Fastmail",
    domains: ["fastmail.com", "fastmail.fm"],
    mailHosts: ["messagingengine.com"],
    imap: "imap.fastmail.com",
    smtp: "smtp.fastmail.com",
    smtpPort: 465,
    appPassword: {
      page: "Fastmail settings",
      url: "https://app.fastmail.com/settings/security",
      path: "Find app passwords.",
    },
  },
  {
    name: "Zoho",
    domains: ["zoho.com", "zohomail.com"],
    imap: "imap.zoho.com",
    smtp: "smtp.zoho.com",
    smtpPort: 465,
    appPassword: {
      page: "your Zoho account",
      url: "https://accounts.zoho.com/home",
      path: "Go to Security, then App Passwords.",
    },
  },
  {
    name: "GMX",
    domains: ["gmx.com"],
    imap: "imap.gmx.com",
    smtp: "mail.gmx.com",
    smtpPort: 587,
  },
  {
    name: "GMX",
    domains: ["gmx.net", "gmx.de", "gmx.at", "gmx.ch"],
    imap: "imap.gmx.net",
    smtp: "mail.gmx.net",
    smtpPort: 587,
  },
  {
    name: "Yandex",
    domains: ["yandex.com", "yandex.ru"],
    mailHosts: ["yandex.net", "yandex.ru"],
    imap: "imap.yandex.com",
    smtp: "smtp.yandex.com",
    smtpPort: 465,
    appPassword: {
      page: "Yandex app passwords",
      url: "https://id.yandex.com/security/app-passwords",
    },
  },
  {
    name: "Mail.com",
    domains: ["mail.com"],
    imap: "imap.mail.com",
    smtp: "smtp.mail.com",
    smtpPort: 587,
  },
];

const MICROSOFT = /^(outlook|hotmail|live|msn)\./;
const MICROSOFT_HOSTS = ["outlook.com", "mx.microsoft"];

export interface Plan {
  email: string;
  kind: "google" | "microsoft" | "password";
  provider?: Provider;
  servers: Servers;
  found: boolean;
}

export function cleanPassword(password: string, { imapHost }: Servers) {
  return imapHost === GMAIL_IMAP ? password.replace(/\s/g, "") : password;
}

const hostedBy = (hosts: string[], suffixes: string[] = []) =>
  hosts.some((host) => suffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`)));

export function planFor(address: string, mailHosts: string[] = []): Plan {
  const email = address.trim();
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  const provider =
    PROVIDERS.find((p) => p.domains.includes(domain)) ??
    PROVIDERS.find((p) => hostedBy(mailHosts, p.mailHosts));
  const microsoft = MICROSOFT.test(domain) || hostedBy(mailHosts, MICROSOFT_HOSTS);
  return {
    email,
    kind: microsoft ? "microsoft" : provider === GMAIL ? "google" : "password",
    provider,
    servers: {
      imapHost: provider?.imap ?? "",
      imapPort: 993,
      smtpHost: provider?.smtp ?? "",
      smtpPort: provider?.smtpPort ?? 465,
      username: email,
    },
    found: provider !== undefined,
  };
}

export async function findPlan(
  email: string,
  { mailHosts, findServers }: Pick<AccountSetup, "mailHosts" | "findServers">,
): Promise<Plan> {
  const known = planFor(email);
  if (known.found || known.kind === "microsoft") return known;
  const hosts = await mailHosts(known.email).catch(() => []);
  const hosted = planFor(email, hosts);
  if (hosted.found || hosted.kind === "microsoft") return hosted;
  const servers = await findServers(known.email, hosts);
  return servers ? { ...hosted, servers, found: true } : hosted;
}
