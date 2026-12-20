import type { ResumableDraft } from "@/types/mail";
import { parseAddresses } from "./addresses";

const composeEvent = "compose-mailto";

function decode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseMailto(url: string): ResumableDraft {
  const rest = url.replace(/^mailto:/i, "");
  const split = rest.indexOf("?");
  const address = split < 0 ? rest : rest.slice(0, split);
  const fields = new Map<string, string>();
  for (const pair of split < 0 ? [] : rest.slice(split + 1).split("&")) {
    const equals = pair.indexOf("=");
    if (equals < 0) continue;
    const name = pair.slice(0, equals).toLowerCase();
    fields.set(name, decode(pair.slice(equals + 1)).replace(/\r\n/g, "\n"));
  }
  const list = (...values: (string | undefined)[]) =>
    parseAddresses(values.filter(Boolean).join(", "));
  return {
    to: list(decode(address), fields.get("to")),
    cc: list(fields.get("cc")),
    bcc: list(fields.get("bcc")),
    subject: fields.get("subject") ?? "",
    text: fields.get("body") ?? "",
    attachments: [],
  };
}

export function composeMailto(url: string) {
  window.dispatchEvent(new CustomEvent(composeEvent, { detail: url }));
}

export function onComposeMailto(handle: (url: string) => void) {
  const listener = (event: Event) => handle((event as CustomEvent<string>).detail);
  window.addEventListener(composeEvent, listener);
  return () => window.removeEventListener(composeEvent, listener);
}
