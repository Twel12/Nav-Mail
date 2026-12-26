import { useSyncExternalStore } from "react";
import { escapeHtml } from "@/lib/emailHtml";
import type { Draft, Signature } from "@/types/mail";
import { forwardMarker } from "./replies";

const ownKey = "signatures";
const gmailKey = "gmailSignatures";

let version = 0;
const listeners = new Set<() => void>();

function saved<T>(key: string): Record<string, T> {
  return JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, T>;
}

function save(key: string, values: object) {
  localStorage.setItem(key, JSON.stringify(values));
  version++;
  listeners.forEach((listener) => listener());
}

export function ownSignature(account: string): string | undefined {
  return saved<string>(ownKey)[account];
}

export function signatureFor(account: string): Signature {
  const own = ownSignature(account);
  if (own !== undefined) {
    const text = own.trim();
    return { text, html: text && `<div>${escapeHtml(text).replaceAll("\n", "<br>")}</div>` };
  }
  const gmail = saved<Signature>(gmailKey)[account];
  return gmail?.html
    ? { text: gmail.text, html: `<div>${gmail.html}</div>` }
    : { text: "", html: "" };
}

export function setSignature(account: string, signature: string) {
  save(ownKey, { ...saved<string>(ownKey), [account]: signature });
}

export function followGmailSignature(account: string) {
  const own = saved<string>(ownKey);
  delete own[account];
  save(ownKey, own);
}

export function moveSignature(from: string, to: string) {
  const own = saved<string>(ownKey);
  if (from in own) save(ownKey, { ...own, [to]: own[from] });
}

export function setGmailSignature(account: string, signature: Signature) {
  save(gmailKey, { ...saved<Signature>(gmailKey), [account]: signature });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSignature(account: string) {
  useSyncExternalStore(subscribe, () => version);
  return signatureFor(account);
}

function insert(content: string, marker: string, before: string, after: string) {
  const at = content.indexOf(marker);
  return at === -1 ? after : content.slice(0, at) + before + content.slice(at);
}

function strip(content: string, before: string, marker: string, after: string) {
  if (content.includes(before + marker)) return content.replace(before + marker, marker);
  return content.endsWith(after) ? content.slice(0, -after.length) : content;
}

function signedBody(body: string, text: string) {
  if (!text) return body;
  return insert(body, forwardMarker, `${text}\n\n`, body ? `${body}\n\n${text}` : text);
}

function unsignedBody(body: string, text: string) {
  if (!text) return body;
  if (body === text) return "";
  return strip(body, `${text}\n\n`, forwardMarker, `\n\n${text}`);
}

export function signed(draft: Draft, { text, html }: Signature): Draft {
  if (!html) return draft;
  return {
    ...draft,
    body: signedBody(draft.body, text),
    html:
      draft.html &&
      insert(draft.html, `<div>${forwardMarker}`, `${html}<br>`, `${draft.html}<br>${html}`),
  };
}

export function unsigned(draft: Draft, { text, html }: Signature): Draft {
  if (!html) return draft;
  return {
    ...draft,
    body: unsignedBody(draft.body, text),
    html: draft.html && strip(draft.html, `${html}<br>`, `<div>${forwardMarker}`, `<br>${html}`),
  };
}
