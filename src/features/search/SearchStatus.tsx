import { cx } from "@/lib/cx";
import { statusText } from "./statusText";
import type { Search } from "./useSearch";
import "./Search.css";

export function SearchStatus({ search, count }: { search: Search; count: number }) {
  const failed = search.failed.length > 0;
  return (
    <div className="search-status">
      <div className={cx("search-status__line", search.searching && "is-searching")} />
      <span role="status">{statusText(search, count)}</span>
      {failed && (
        <button type="button" onClick={search.retry}>
          Try again
        </button>
      )}
    </div>
  );
}
