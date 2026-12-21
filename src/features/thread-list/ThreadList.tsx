import {
  MailCheck,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  SquareCheck,
  SquareMinus,
  SquarePen,
  X,
} from "lucide-react";
import { type MouseEvent, useCallback, useRef, useState } from "react";
import type { Layout } from "@/app/useLayout";
import { IconButton } from "@/components/IconButton";
import { cx } from "@/lib/cx";
import { keyLabel } from "@/lib/keys";
import { groupByDate } from "@/features/mailbox/selectors";
import { ThreadActionButtons } from "@/features/mailbox/ThreadActionButtons";
import type { ThreadAction } from "@/features/mailbox/threadActions";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Selection } from "@/features/mailbox/useSelection";
import type { Thread, View } from "@/types/mail";
import { ThreadContextMenu } from "./ThreadContextMenu";
import { ThreadRow } from "./ThreadRow";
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
}: Props) {
  const { loaded } = useMailbox();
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
            <span className="thread-list__icon">{view.icon}</span>
            <h1 className="thread-list__title">{view.name}</h1>
            <span className="thread-list__count">{threads.length}</span>
            <div className="thread-list__spacer" data-tauri-drag-region />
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
              onClick={onCompose}
            />
          </>
        )}
      </header>

      <div ref={scroll} className="thread-list__scroll">
        {loaded && threads.length === 0 && (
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
                selected={thread.id === selectedId}
                checked={selection.isChecked(thread.id)}
                open={thread.id === openId}
                menuOpen={thread.id === menuThread?.id}
                onClick={(event) => {
                  if (event.shiftKey || event.metaKey || event.ctrlKey) select(event, thread.id);
                  else onOpen(thread.id);
                }}
                onCheck={(event) => select(event, thread.id)}
                onAction={onAction}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setMenu({ id: thread.id, x: event.clientX, y: event.clientY });
                }}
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
