import type { Person, Recipients } from "@/types/mail";

export function formatAddress({ name, email }: Person) {
  if (!name || name === email) return email;
  if (/[",;:<>@()[\]\\]/.test(name)) return `"${name.replace(/["\\]/g, "\\$&")}" <${email}>`;
  return `${name} <${email}>`;
}

export function formatAddresses(people: Person[]) {
  return people.map(formatAddress).join(", ");
}

export function parseAddresses(value: string): Person[] {
  const parts = value.match(/(?:"(?:[^"\\]|\\.)*"|[^,])+/g) ?? [];
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^(.*)<([^>]+)>$/);
      if (!match) return { name: part, email: part };
      const name = match[1]
        .trim()
        .replace(/^"(.*)"$/, "$1")
        .replace(/\\(.)/g, "$1");
      return { name: name || match[2], email: match[2].trim() };
    });
}

export function sameAddress(a: Person, b: Person) {
  return a.email.toLowerCase() === b.email.toLowerCase();
}

export function hasRecipients({ to, cc, bcc }: Recipients) {
  return [to, cc, bcc].some((field) => field.trim() !== "");
}

export function trimRecipients({ to, cc, bcc }: Recipients): Recipients {
  return { to: to.trim(), cc: cc.trim(), bcc: bcc.trim() };
}

export function displayNames(people: Person[]) {
  return people.map((person) => person.name || person.email).join(", ");
}

export function recipientSummary(recipients: Recipients) {
  return (
    [
      ["To", recipients.to],
      ["Cc", recipients.cc],
      ["Bcc", recipients.bcc],
    ] as const
  )
    .filter(([, value]) => value.trim() !== "")
    .map(([label, value]) => `${label} ${displayNames(parseAddresses(value))}`)
    .join(" · ");
}
