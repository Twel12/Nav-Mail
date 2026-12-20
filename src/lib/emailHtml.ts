const blockedPolicy =
  "default-src 'none'; img-src data: cid:; style-src 'unsafe-inline'; font-src data:";
const remotePolicy =
  "default-src 'none'; img-src data: cid: https: http:; style-src 'unsafe-inline' https:; font-src data: https:";

const baseStyle = `
  html { color-scheme: light; overflow: hidden; }
  body {
    display: flow-root;
    transform-origin: 0 0;
    margin: 0;
    padding: 0;
    font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
    color: #222;
    background: #fff;
    overflow-wrap: break-word;
  }
  img { max-width: 100%; height: auto; }
  table { max-width: 100%; }
  pre, [style*="white-space:pre"], [style*="white-space: pre"] {
    white-space: pre-wrap !important;
    overflow-wrap: anywhere;
  }
`;

const darkStyle = `
  @media screen {
    html { color-scheme: dark; }
    body { color: rgba(255, 255, 255, 0.81); background: transparent; }
    a { color: #529cca; }
  }
`;

const invertedStyle = `
  @media screen {
    html { color-scheme: dark; background: #1a1a1a; }
    body { filter: invert(1) hue-rotate(180deg) contrast(0.8); }
    img, video, picture, [background], [style*="background-image"], [style*="url("] {
      filter: contrast(1.25) hue-rotate(180deg) invert(1);
    }
  }
`;

export type Look = "light" | "dark" | "inverted";

const lookStyles: Record<Look, string> = {
  light: baseStyle,
  dark: baseStyle + darkStyle,
  inverted: baseStyle + invertedStyle,
};

const ownColorsPattern = /<style\b|<[^>]*\b(?:bgcolor|color|background(?:-color)?)\s*[:=]/i;

export function hasOwnColors(html: string) {
  return ownColorsPattern.test(html);
}

const remotePattern =
  /(?:\b(?:src|background|srcset)\s*=\s*["']?\s*|url\(\s*["']?\s*)(?:https?:)?\/\//i;

export function hasRemoteContent(html: string) {
  return remotePattern.test(html);
}

export function emailDocument(html: string, allowRemote: boolean, look: Look = "light") {
  const policy = allowRemote ? remotePolicy : blockedPolicy;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><base target="_blank"><style>${lookStyles[look]}</style></head><body>${html}</body></html>`;
}

export function isExternalLink(href: string) {
  return /^(https?:|mailto:)/i.test(href);
}

const shownHostPattern = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#]\S*)?$/i;

function site(host: string) {
  return host.toLowerCase().replace(/^www\./, "");
}

export interface LinkCheck {
  href: string;
  shown: string;
  host: string;
}

export function checkLink(link: HTMLAnchorElement): LinkCheck | null {
  const shown = link.textContent?.trim() ?? "";
  const host = misleadingHost(shown, link.href);
  return host ? { href: link.href, shown, host } : null;
}

export function misleadingHost(text: string, href: string) {
  if (!/^https?:/i.test(href)) return null;
  const shown = text.trim().match(shownHostPattern)?.[1];
  if (!shown) return null;
  const actual = new URL(href).hostname;
  const expected = new URL(`https://${shown}`).hostname;
  if (site(actual) === site(expected) || site(actual).endsWith(`.${site(expected)}`)) return null;
  return actual;
}

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  zwnj: "",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
};

function decodeEntity(match: string, entity: string) {
  if (entity[0] !== "#") return entities[entity.toLowerCase()] ?? match;
  const code =
    entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
  return Number.isNaN(code) ? match : String.fromCodePoint(code);
}

export function htmlToText(html: string) {
  return html
    .replace(/<(head|style|script)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table|blockquote)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, decodeEntity)
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
