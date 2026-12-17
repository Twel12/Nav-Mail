export interface CommandError {
  kind: string;
  message: string;
}

export function toCommandError(error: unknown): CommandError {
  if (typeof error === "object" && error && "kind" in error && "message" in error) {
    return error as CommandError;
  }
  return { kind: "other", message: error instanceof Error ? error.message : String(error) };
}
