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
    overflow-wrap: anywhere;
  }
  img { max-width: 100%; height: auto; }
  table { max-width: 100%; }
`;

const darkStyle = `
  html { color-scheme: dark; }
  body { color: rgba(255, 255, 255, 0.81); background: transparent; }
  a { color: #529cca; }
`;

const ownColorsPattern = /<style\b|<[^>]*\b(?:bgcolor|color|background(?:-color)?)\s*[:=]/i;

export function hasOwnColors(html: string) {
  return ownColorsPattern.test(html);
}

const remotePattern =
  /(?:\b(?:src|background|srcset)\s*=\s*["']?\s*|url\(\s*["']?\s*)(?:https?:)?\/\//i;

export function hasRemoteContent(html: string) {
  return remotePattern.test(html);
}

export function emailDocument(html: string, allowRemote: boolean, dark = false) {
  const policy = allowRemote ? remotePolicy : blockedPolicy;
  const style = dark ? baseStyle + darkStyle : baseStyle;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><base target="_blank"><style>${style}</style></head><body>${html}</body></html>`;
}

export function isExternalLink(href: string) {
  return /^(https?:|mailto:)/i.test(href);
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
