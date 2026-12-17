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
  const trim = (field: string) => field.replace(/^[\s,]+|[\s,]+$/g, "");
  return { to: trim(to), cc: trim(cc), bcc: trim(bcc) };
}

function lastSeparator(value: string) {
  let quoted = false;
  let last = -1;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '"' && value[i - 1] !== "\\") quoted = !quoted;
    else if (value[i] === "," && !quoted) last = i;
  }
  return last;
}

export function typedAddress(value: string) {
  return value.slice(lastSeparator(value) + 1).trim();
}

export function completeAddress(value: string, person: Person) {
  const head = value.slice(0, lastSeparator(value) + 1);
  return `${head}${head ? " " : ""}${formatAddress(person)}, `;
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
    .map(([label, value]) => [label, displayNames(parseAddresses(value))] as const);
}
