import type { Message } from "@/types/mail";

const addressPattern = /[^\s<>"'(),;:@]+@[^\s<>"'(),;:@]+\.[a-z]{2,}/i;

export function senderWarning({ from, body }: Message) {
  if (body?.unverified) {
    return `Nav Mail couldn't confirm this was sent by ${from.email}. Be careful with its links and attachments.`;
  }
  const shown = from.name.match(addressPattern)?.[0];
  if (shown && shown.toLowerCase() !== from.email.toLowerCase()) {
    return `The name shows ${shown}, but this was sent from ${from.email}.`;
  }
  return null;
}
