import { escapeHtml } from "@/lib/emailHtml";
import type { Draft } from "@/types/mail";
import { forwardMarker } from "./replies";

const storageKey = "signatures";

type Signatures = Record<string, string>;

function saved(): Signatures {
  return JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Signatures;
}

export function signatureFor(account: string) {
  return saved()[account] ?? "";
}

export function setSignature(account: string, signature: string) {
  localStorage.setItem(storageKey, JSON.stringify({ ...saved(), [account]: signature }));
}

function insert(content: string, marker: string, before: string, after: string) {
  const at = content.indexOf(marker);
  return at === -1 ? after : content.slice(0, at) + before + content.slice(at);
}

function parts(signature: string) {
  const text = signature.trim();
  return { text, html: `<div>${escapeHtml(text).replaceAll("\n", "<br>")}</div>` };
}

function strip(content: string, before: string, marker: string, after: string) {
  if (content.includes(before + marker)) return content.replace(before + marker, marker);
  return content.endsWith(after) ? content.slice(0, -after.length) : content;
}

export function signed(draft: Draft, signature: string): Draft {
  const { text, html } = parts(signature);
  if (!text) return draft;
  return {
    ...draft,
    body: insert(
      draft.body,
      forwardMarker,
      `${text}\n\n`,
      draft.body ? `${draft.body}\n\n${text}` : text,
    ),
    html:
      draft.html &&
      insert(draft.html, `<div>${forwardMarker}`, `${html}<br>`, `${draft.html}<br>${html}`),
  };
}

export function unsigned(draft: Draft, signature: string): Draft {
  const { text, html } = parts(signature);
  if (!text) return draft;
  return {
    ...draft,
    body: draft.body === text ? "" : strip(draft.body, `${text}\n\n`, forwardMarker, `\n\n${text}`),
    html: draft.html && strip(draft.html, `${html}<br>`, `<div>${forwardMarker}`, `<br>${html}`),
  };
}
