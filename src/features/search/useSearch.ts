import { useEffect, useMemo, useState } from "react";
import type { SearchResult } from "@/features/mailbox/mailboxContext";
import { useMailbox } from "@/features/mailbox/useMailbox";

export interface Search {
  ids: string[];
  searching: boolean;
  failed: string[];
  more: boolean;
  retry: () => void;
}

const nothing: SearchResult = { ids: [], failed: [], more: false };

export function useSearch(query: string, delay = 0): Search {
  const { search, searchCached } = useMailbox();
  const [attempt, setAttempt] = useState(0);
  const [cached, setCached] = useState<{ query: string; ids: string[] }>();
  const [found, setFound] = useState<{ query: string; attempt: number; result: SearchResult }>();

  useEffect(() => {
    if (!query) return;
    let current = true;
    searchCached(query).then((ids) => {
      if (current) setCached({ query, ids });
    });
    return () => {
      current = false;
    };
  }, [query, searchCached]);

  useEffect(() => {
    if (!query) return;
    let current = true;
    const timer = setTimeout(
      () =>
        search(query).then((result) => {
          if (current) setFound({ query, attempt, result });
        }),
      delay,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, delay, attempt, search]);

  const done = found?.query === query && found.attempt === attempt;
  const result = done ? found.result : nothing;
  const saved = cached?.query === query ? cached.ids : nothing.ids;
  const ids = useMemo(() => [...saved, ...result.ids], [saved, result.ids]);
  return {
    ids,
    searching: query !== "" && !done,
    failed: result.failed,
    more: result.more,
    retry: () => setAttempt(attempt + 1),
  };
}
