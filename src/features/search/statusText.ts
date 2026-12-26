import type { Search } from "./useSearch";

type Progress = Pick<Search, "searching" | "failed" | "more">;

export function statusText({ searching, failed, more }: Progress, count: number) {
  const conversations = `${count.toLocaleString()} ${count === 1 ? "conversation" : "conversations"}`;
  if (searching) {
    return count ? `${conversations} so far, still searching…` : "Searching all your mail…";
  }
  if (failed.length) {
    return `Couldn't search ${failed.join(", ")} online. Only mail saved on this computer is included.`;
  }
  if (!count) return "No mail found";
  return more ? `Newest ${conversations}. Add a word to narrow it down.` : conversations;
}
