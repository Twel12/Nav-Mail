import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/Modal";
import { cx } from "@/lib/cx";
import { isComposing, keyLabel } from "@/lib/keys";
import { contacts } from "@/features/mailbox/selectors";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { allViews } from "@/features/mailbox/views";
import { type PaletteHandlers, type PaletteItem, paletteItems } from "./paletteItems";
import "./CommandPalette.css";

const SEARCH_DELAY = 400;
const SEARCH_MIN = 3;

interface Found {
  query: string;
  ids: string[];
}

interface Props extends Omit<PaletteHandlers, "onSync" | "onAddAccount"> {
  onClose: () => void;
}

export function CommandPalette({ onClose, ...handlers }: Props) {
  const mailbox = useMailbox();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [cached, setCached] = useState<Found>({ query: "", ids: [] });
  const [found, setFound] = useState<Found>({ query: "", ids: [] });
  const q = query.trim();
  const searchable = q.length >= SEARCH_MIN;
  const { search, searchCached } = mailbox;

  useEffect(() => {
    if (!searchable) return;
    let current = true;
    searchCached(q).then((ids) => {
      if (current) setCached({ query: q, ids });
    });
    return () => {
      current = false;
    };
  }, [q, searchable, searchCached]);

  useEffect(() => {
    if (!searchable) return;
    let current = true;
    const timer = setTimeout(
      () =>
        search(q).then((ids) => {
          if (current) setFound({ query: q, ids });
        }),
      SEARCH_DELAY,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [q, searchable, search]);

  const people = useMemo(
    () =>
      contacts(
        mailbox.threads,
        mailbox.accounts.map((account) => account.email),
      ),
    [mailbox.threads, mailbox.accounts],
  );
  const ids = [cached, found].flatMap((result) => (result.query === q ? result.ids : []));
  const searching = searchable && found.query !== q;
  const items = paletteItems(query, mailbox.threads, ids, allViews(mailbox), people, {
    ...handlers,
    onSync: mailbox.sync,
    onAddAccount: mailbox.addAccount,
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

      <div className="palette__list" role="listbox">
        {items.length === 0 && (
          <div className="palette__empty">{searching ? "Searching…" : "No results"}</div>
        )}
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
