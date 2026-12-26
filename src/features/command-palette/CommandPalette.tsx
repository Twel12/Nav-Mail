import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Modal } from "@/components/Modal";
import { cx } from "@/lib/cx";
import { isComposing, keyLabel } from "@/lib/keys";
import { contacts, matchesSearch } from "@/features/mailbox/selectors";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { allViews } from "@/features/mailbox/views";
import { SearchStatus } from "@/features/search/SearchStatus";
import { useSearch } from "@/features/search/useSearch";
import { type PaletteHandlers, type PaletteItem, paletteItems } from "./paletteItems";
import "./CommandPalette.css";

const SEARCH_DELAY = 400;
const SEARCH_MIN = 3;

interface Props extends Omit<PaletteHandlers, "onSync"> {
  initialQuery: string;
  onClose: () => void;
}

export function CommandPalette({ initialQuery, onClose, ...handlers }: Props) {
  const mailbox = useMailbox();
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const q = query.trim();
  const search = useSearch(q.length >= SEARCH_MIN ? q : "", SEARCH_DELAY);

  const people = useMemo(
    () =>
      contacts(
        mailbox.threads,
        mailbox.accounts.map((account) => account.email),
      ),
    [mailbox.threads, mailbox.accounts],
  );
  const items = paletteItems(query, mailbox.threads, search.ids, allViews(mailbox), people, {
    ...handlers,
    onSync: mailbox.sync,
  });
  const current = Math.min(active, items.length - 1);

  const run = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <Modal label="Command palette" className="palette" onClose={onClose}>
      <div className="palette__input">
        <Search size={18} />
        <input
          autoFocus
          onFocus={(e) => e.target.select()}
          value={query}
          placeholder="Search mail or type a command…"
          aria-label="Search mail or type a command"
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (isComposing(e)) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((current + step + items.length) % items.length);
            }
            if (e.key === "Enter") run(items[current]);
          }}
        />
      </div>

      {q.length >= SEARCH_MIN && (
        <SearchStatus
          search={search}
          count={mailbox.threads.filter((thread) => matchesSearch(thread, q, search.ids)).length}
        />
      )}

      <div className="palette__list" role="listbox">
        {items.map((item, i) => (
          <div key={`${item.section}:${item.key}`}>
            {item.section !== items[i - 1]?.section && (
              <div className="palette__section">{item.section}</div>
            )}
            <button
              type="button"
              role="option"
              aria-selected={i === current}
              className={cx("palette__item", i === current && "is-active")}
              onMouseMove={() => setActive(i)}
              onClick={() => run(item)}
              ref={(el) => {
                if (i === current) el?.scrollIntoView({ block: "nearest" });
              }}
            >
              <span className="palette__icon">{item.icon}</span>
              <span className="palette__title">{item.title}</span>
              {item.detail && <span className="palette__detail">{item.detail}</span>}
              {item.shortcut && <kbd>{item.shortcut}</kbd>}
            </button>
          </div>
        ))}
      </div>

      <footer className="palette__footer">
        <span>
          <kbd>↑↓</kbd> to navigate
        </span>
        <span>
          <kbd>{keyLabel("enter")}</kbd> to open
        </span>
        <span>
          <kbd>esc</kbd> to close
        </span>
      </footer>
    </Modal>
  );
}
