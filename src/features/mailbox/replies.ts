import { formatAddress, formatAddresses, sameAddress } from "@/lib/addresses";
import { escapeHtml, htmlToText } from "@/lib/emailHtml";
import { formatLongDate } from "@/lib/format";
import type { Draft, Message, Person, ResumableDraft, Thread } from "@/types/mail";
import { lastMessage } from "./selectors";

export const forwardMarker = "---------- Forwarded message ---------";

export type ReplyMode = "reply" | "replyAll" | "forward";
export type ReplyFields = Pick<Draft, "to" | "cc" | "bcc" | "subject">;

export function savedFields(saved: ResumableDraft): ReplyFields {
  return {
    to: formatAddresses(saved.to),
    cc: formatAddresses(saved.cc),
    bcc: formatAddresses(saved.bcc),
    subject: saved.subject,
  };
}

function prefixed(subject: string, prefix: "Re" | "Fwd") {
  const existing = prefix === "Re" ? /^re:/i : /^fwd?:/i;
  return existing.test(subject) ? subject : `${prefix}: ${subject}`;
}

function unique(people: Person[], excluded: Person[] = []) {
  const result: Person[] = [];
  for (const person of people) {
    if (![...excluded, ...result].some((other) => sameAddress(person, other))) result.push(person);
  }
  return result;
}

export function replyFields(thread: Thread, account: Person, mode: ReplyMode): ReplyFields {
  if (mode === "forward") {
    return { to: "", cc: "", bcc: "", subject: prefixed(thread.subject, "Fwd") };
  }
  const last = lastMessage(thread);
  const fromMe = sameAddress(last.from, account);
  const sender = last.replyTo.length > 0 ? last.replyTo : [last.from];
  const to = unique(fromMe ? last.to : sender);
  const cc =
    mode === "replyAll"
      ? unique(fromMe ? last.cc : [...last.to, ...last.cc], [account, ...to])
      : [];
  return {
    to: formatAddresses(to),
    cc: formatAddresses(cc),
    bcc: "",
    subject: prefixed(thread.subject, "Re"),
  };
}

export function canReplyAll(thread: Thread, account: Person) {
  return replyFields(thread, account, "replyAll").cc !== "";
}

function messageText({ body, snippet }: Message) {
  if (body?.text) return body.text;
  if (body?.html) return htmlToText(body.html);
  return snippet;
}

function forwardHeader(message: Message, subject: string) {
  const header = [
    forwardMarker,
    `From: ${formatAddress(message.from)}`,
    `Date: ${formatLongDate(message.date)}`,
    `Subject: ${subject}`,
    `To: ${formatAddresses(message.to)}`,
  ];
  if (message.cc.length > 0) header.push(`Cc: ${formatAddresses(message.cc)}`);
  return header;
}

export function forwardedText(message: Message, subject: string) {
  return `${forwardHeader(message, subject).join("\n")}\n\n${messageText(message)}`;
}

export function forwardHtml(note: string, message: Message, subject: string) {
  const header = forwardHeader(message, subject).map(escapeHtml).join("<br>");
  const original =
    message.body?.html ??
    `<div style="white-space:pre-wrap">${escapeHtml(messageText(message))}</div>`;
  return `${note ? `${note}<br>` : ""}<div>${header}</div><br>${original}`;
}

export function forwardBody(note: string, message: Message, subject: string) {
  const forwarded = forwardedText(message, subject);
  return note ? `${note}\n\n${forwarded}` : forwarded;
}
