import { useState } from "react";
import type { Thread } from "@/types/mail";
import { rangeIds } from "./selectors";

export function useSelection(threads: Thread[]) {
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const checked = threads.filter((thread) => ids.has(thread.id));

  const toggle = (id: string) => {
    const next = new Set(ids);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setIds(next);
    setAnchor(id);
  };

  const extend = (id: string) => {
    setIds(new Set([...ids, ...rangeIds(threads, anchor ?? id, id)]));
    setAnchor(id);
  };

  const selectAll = () => setIds(new Set(threads.map((thread) => thread.id)));

  const clear = () => {
    setIds(new Set());
    setAnchor(null);
  };

  return { checked, isChecked: (id: string) => ids.has(id), toggle, extend, selectAll, clear };
}

export type Selection = ReturnType<typeof useSelection>;
