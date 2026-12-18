const storageKey = "undoSendSeconds";
const defaultSeconds = 5;

export const undoSendChoices = [0, 5, 10, 20] as const;

export type UndoSendSeconds = (typeof undoSendChoices)[number];

export function undoSendSeconds(): UndoSendSeconds {
  const saved = Number(localStorage.getItem(storageKey) ?? defaultSeconds);
  return undoSendChoices.find((choice) => choice === saved) ?? defaultSeconds;
}

export function setUndoSendSeconds(seconds: UndoSendSeconds) {
  localStorage.setItem(storageKey, String(seconds));
}
