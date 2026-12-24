import type { Servers } from "@/types/mail";

interface Provider {
  name: string;
  domains: string[];
  imap: string;
  smtp: string;
  smtpPort: number;
  appPassword: boolean;
}

const PROVIDERS: Provider[] = [
  {
    name: "iCloud",
    domains: ["icloud.com", "me.com", "mac.com"],
    imap: "imap.mail.me.com",
    smtp: "smtp.mail.me.com",
    smtpPort: 587,
    appPassword: true,
  },
  {
    name: "Yahoo",
    domains: ["yahoo.com", "ymail.com", "rocketmail.com"],
    imap: "imap.mail.yahoo.com",
    smtp: "smtp.mail.yahoo.com",
    smtpPort: 465,
    appPassword: true,
  },
  {
    name: "AOL",
    domains: ["aol.com"],
    imap: "imap.aol.com",
    smtp: "smtp.aol.com",
    smtpPort: 465,
    appPassword: true,
  },
  {
    name: "Fastmail",
    domains: ["fastmail.com", "fastmail.fm"],
    imap: "imap.fastmail.com",
    smtp: "smtp.fastmail.com",
    smtpPort: 465,
    appPassword: true,
  },
  {
    name: "Zoho",
    domains: ["zoho.com", "zohomail.com"],
    imap: "imap.zoho.com",
    smtp: "smtp.zoho.com",
    smtpPort: 465,
    appPassword: true,
  },
  {
    name: "GMX",
    domains: ["gmx.com"],
    imap: "imap.gmx.com",
    smtp: "mail.gmx.com",
    smtpPort: 587,
    appPassword: false,
  },
  {
    name: "GMX",
    domains: ["gmx.net", "gmx.de", "gmx.at", "gmx.ch"],
    imap: "imap.gmx.net",
    smtp: "mail.gmx.net",
    smtpPort: 587,
    appPassword: false,
  },
  {
    name: "Yandex",
    domains: ["yandex.com", "yandex.ru"],
    imap: "imap.yandex.com",
    smtp: "smtp.yandex.com",
    smtpPort: 465,
    appPassword: true,
  },
  {
    name: "Mail.com",
    domains: ["mail.com"],
    imap: "imap.mail.com",
    smtp: "smtp.mail.com",
    smtpPort: 587,
    appPassword: false,
  },
];

const MICROSOFT = /^(outlook|hotmail|live|msn)\./;
const GOOGLE = ["gmail.com", "googlemail.com"];

export interface Setup {
  servers: Servers;
  hint?: string;
  unsupported: boolean;
}

export function setupFor(email: string): Setup {
  const address = email.trim();
  const domain = address.split("@")[1]?.toLowerCase() ?? "";
  const provider = PROVIDERS.find((p) => p.domains.includes(domain));
  const servers: Servers = {
    imapHost: provider?.imap ?? (domain && `imap.${domain}`),
    imapPort: 993,
    smtpHost: provider?.smtp ?? (domain && `smtp.${domain}`),
    smtpPort: provider?.smtpPort ?? 587,
    username: address,
  };
  if (MICROSOFT.test(domain)) {
    return {
      servers,
      hint: "Outlook needs Microsoft sign-in, which Nav Mail doesn't support yet.",
      unsupported: true,
    };
  }
  if (GOOGLE.includes(domain)) {
    return { servers, hint: "Gmail works best with Google sign-in.", unsupported: false };
  }
  return {
    servers,
    hint: provider?.appPassword
      ? `Use an app password from your ${provider.name} account settings.`
      : undefined,
    unsupported: false,
  };
}
