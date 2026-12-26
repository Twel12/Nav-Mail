import {
  MailCheck,
  Menu,
  SearchX,
  PanelRightClose,
  PanelRightOpen,
  SquareCheck,
  SquareMinus,
  SquarePen,
  X,
} from "lucide-react";
import { type MouseEvent, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Layout } from "@/app/useLayout";
import { IconButton } from "@/components/IconButton";
import { cx } from "@/lib/cx";
import { keyLabel } from "@/lib/keys";
import { groupByDate } from "@/features/mailbox/selectors";
import { ThreadActionButtons } from "@/features/mailbox/ThreadActionButtons";
import type { ThreadAction } from "@/features/mailbox/threadActions";
import { useSyncStatus } from "@/features/mailbox/syncStatus";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Selection } from "@/features/mailbox/useSelection";
import { SearchBar } from "@/features/search/SearchBar";
import { SearchStatus } from "@/features/search/SearchStatus";
import type { Search } from "@/features/search/useSearch";
import type { Thread, View } from "@/types/mail";
import { FirstMail } from "./FirstMail";
import { ThreadContextMenu } from "./ThreadContextMenu";
import { type RowHandlers, ThreadRow } from "./ThreadRow";
import { useRenderLimit } from "./useRenderLimit";
import "./ThreadList.css";

interface Props {
  view: View;
  threads: Thread[];
  selectedId: string | null;
  openId: string | null;
  selection: Selection;
  onOpen: (id: string) => void;
  onAction: (threads: Thread[], action: ThreadAction) => void;
  onMenu: () => void;
  onCompose: () => void;
  layout: Layout;
  onToggleLayout: () => void;
  unreadOnly: boolean;
  onToggleUnreadOnly: () => void;
  search: Search;
  onEditSearch: () => void;
  onCloseSearch: () => void;
}

export function ThreadList({
  view,
  threads,
  selectedId,
  openId,
  selection,
  onOpen,
  onAction,
  onMenu,
  onCompose,
  layout,
  onToggleLayout,
  unreadOnly,
  onToggleUnreadOnly,
  search,
  onEditSearch,
  onCloseSearch,
}: Props) {
  const { loaded, accounts, labels, threads: allThreads } = useMailbox();
  const syncing = useSyncStatus().state === "syncing";
  const gettingMail = syncing && allThreads.length === 0;
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const menuThread = menu && threads.find((thread) => thread.id === menu.id);
  const closeMenu = useCallback(() => setMenu(null), []);
  const { checked } = selection;
  const selecting = checked.length > 0;
  const allChecked = checked.length === threads.length;
  const menuTargets =
    menuThread &&
    (selection.isChecked(menuThread.id) && checked.length > 1 ? checked : [menuThread]);

  const scroll = useRef<HTMLDivElement>(null);
  const keepIndex = Math.max(
    ...[selectedId, openId].map((id) => threads.findIndex((thread) => thread.id === id)),
  );
  const { count, sentinel } = useRenderLimit(scroll, threads.length, keepIndex);

  const select = (event: MouseEvent, id: string) => {
    if (event.shiftKey) selection.extend(id);
    else selection.toggle(id);
  };

  const latest = useRef({ onOpen, onAction, select });
  useLayoutEffect(() => {
    latest.current = { onOpen, onAction, select };
  });
  const handlers = useMemo<RowHandlers>(
    () => ({
      click: (event, id) => {
        if (event.shiftKey || event.metaKey || event.ctrlKey) latest.current.select(event, id);
        else latest.current.onOpen(id);
      },
      check: (event, id) => latest.current.select(event, id),
      menu: (event, id) => {
        event.preventDefault();
        setMenu({ id, x: event.clientX, y: event.clientY });
      },
      action: (threads, action) => latest.current.onAction(threads, action),
    }),
    [],
  );

  return (
    <section className={cx("thread-list", selecting && "is-selecting")}>
      <header className="thread-list__header" data-tauri-drag-region>
        <IconButton
          icon={Menu}
          iconSize={18}
          label="Menu"
          className="thread-list__menu"
          onClick={onMenu}
        />
        {selecting ? (
          <>
            <IconButton
              icon={allChecked ? SquareCheck : SquareMinus}
              iconSize={17}
              label={allChecked ? "Deselect all" : `Select all (${keyLabel("mod+a")})`}
              onClick={allChecked ? selection.clear : selection.selectAll}
            />
            <ThreadActionButtons threads={checked} iconSize={16} onAction={onAction} />
            <h1 className="thread-list__title">{checked.length} selected</h1>
            <div className="thread-list__spacer" data-tauri-drag-region />
            <IconButton
              icon={X}
              iconSize={17}
              label="Clear selection (Esc)"
              onClick={selection.clear}
            />
          </>
        ) : (
          <>
            {view.search ? (
              <SearchBar query={view.search} onEdit={onEditSearch} onClose={onCloseSearch} />
            ) : (
              <>
                <span className="thread-list__icon">{view.icon}</span>
                <h1 className="thread-list__title">{view.name}</h1>
                <span className="thread-list__count">{threads.length}</span>
                <div className="thread-list__spacer" data-tauri-drag-region />
              </>
            )}
            <button
              type="button"
              className={cx("thread-list__filter", unreadOnly && "is-active")}
              aria-pressed={unreadOnly}
              title={`Show unread only (${keyLabel("shift+u")})`}
              onClick={onToggleUnreadOnly}
            >
              Unread
            </button>
            <IconButton
              icon={layout === "split" ? PanelRightClose : PanelRightOpen}
              iconSize={17}
              label={layout === "split" ? "Full-width view" : "Split view"}
              className="thread-list__layout"
              onClick={onToggleLayout}
            />
            <IconButton
              icon={SquarePen}
              iconSize={17}
              label="New message (C)"
              className="thread-list__compose"
              onClick={onCompose}
            />
          </>
        )}
      </header>

      {view.search && <SearchStatus search={search} count={threads.length} />}

      <div ref={scroll} className="thread-list__scroll">
        {loaded && gettingMail && !view.search && <FirstMail />}
        {view.search && threads.length === 0 && !search.searching && search.failed.length === 0 && (
          <div className="thread-list__empty">
            <SearchX size={36} strokeWidth={1.5} className="thread-list__empty-icon" />
            <div>
              {unreadOnly ? "No unread mail" : "No mail"} matches “{view.search}”
            </div>
          </div>
        )}
        {loaded && threads.length === 0 && !gettingMail && !view.search && (
          <div className="thread-list__empty">
            <MailCheck size={36} strokeWidth={1.5} className="thread-list__empty-icon" />
            <div>{unreadOnly ? "No unread mail here" : "You're all caught up"}</div>
          </div>
        )}
        {groupByDate(threads.slice(0, count)).map(([group, items]) => (
          <div key={group}>
            <div className="thread-list__group">{group}</div>
            {items.map((thread) => (
              <ThreadRow
                key={thread.id}
                thread={thread}
                accounts={accounts}
                labels={labels}
                selected={thread.id === selectedId}
                checked={selection.isChecked(thread.id)}
                open={thread.id === openId}
                menuOpen={thread.id === menuThread?.id}
                handlers={handlers}
              />
            ))}
          </div>
        ))}
        {count < threads.length && <div ref={sentinel} className="thread-list__more" />}
      </div>

      {menu && menuTargets && (
        <ThreadContextMenu
          threads={menuTargets}
          x={menu.x}
          y={menu.y}
          onOpen={onOpen}
          onAction={onAction}
          onClose={closeMenu}
        />
      )}
    </section>
  );
}
