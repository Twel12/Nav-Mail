const blockedPolicy =
  "default-src 'none'; img-src data: cid:; style-src 'unsafe-inline'; font-src data:";
const remotePolicy =
  "default-src 'none'; img-src data: cid: https: http:; style-src 'unsafe-inline' https:; font-src data: https:";

const baseStyle = `
  html { color-scheme: light; }
  body {
    margin: 0;
    padding: 20px;
    font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
    color: #222;
    background: #fff;
    overflow-wrap: anywhere;
  }
  img { max-width: 100%; height: auto; }
  table { max-width: 100%; }
`;

const remotePattern =
  /(?:\b(?:src|background|srcset)\s*=\s*["']?\s*|url\(\s*["']?\s*)(?:https?:)?\/\//i;

export function hasRemoteContent(html: string) {
  return remotePattern.test(html);
}

export function emailDocument(html: string, allowRemote: boolean) {
  const policy = allowRemote ? remotePolicy : blockedPolicy;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><base target="_blank"><style>${baseStyle}</style></head><body>${html}</body></html>`;
}

export function isExternalLink(href: string) {
  return /^(https?:|mailto:)/i.test(href);
}
