export function slashTriggered(text: string, caret: number) {
  return text[caret - 1] === "/" && (caret === 1 || /\s/.test(text[caret - 2]));
}

export function slashQuery(text: string, start: number, caret: number) {
  if (caret <= start || text[start] !== "/") return null;
  const query = text.slice(start + 1, caret);
  return /\s/.test(query) ? null : query;
}

export function removeSlashQuery(text: string, start: number, query: string) {
  return text.slice(0, start) + text.slice(start + 1 + query.length);
}
