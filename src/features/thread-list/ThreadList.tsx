import { MailCheck, Menu, SquarePen } from "lucide-react";
import { useCallback, useState } from "react";
import { IconButton } from "@/components/IconButton";
import { groupByDate } from "@/features/mailbox/selectors";
import type { ThreadAction } from "@/features/mailbox/threadActions";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Thread, View } from "@/types/mail";
import { ThreadContextMenu } from "./ThreadContextMenu";
import { ThreadRow } from "./ThreadRow";
import "./ThreadList.css";

interface Props {
  view: View;
  threads: Thread[];
  selectedId: string | null;
  openId: string | null;
  onOpen: (id: string) => void;
  onAction: (thread: Thread, action: ThreadAction) => void;
  onMenu: () => void;
  onCompose: () => void;
}

export function ThreadList({
  view,
  threads,
  selectedId,
  openId,
  onOpen,
  onAction,
  onMenu,
  onCompose,
}: Props) {
  const { loaded } = useMailbox();
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const menuThread = menu && threads.find((thread) => thread.id === menu.id);
  const closeMenu = useCallback(() => setMenu(null), []);

  return (
    <section className="thread-list">
      <header className="thread-list__header" data-tauri-drag-region>
        <IconButton
          icon={Menu}
          iconSize={18}
          label="Menu"
          className="thread-list__menu"
          onClick={onMenu}
        />
        <span className="thread-list__icon">{view.icon}</span>
        <h1 className="thread-list__title">{view.name}</h1>
        <span className="thread-list__count">{threads.length}</span>
        <div className="thread-list__spacer" data-tauri-drag-region />
        <IconButton icon={SquarePen} iconSize={17} label="New message (C)" onClick={onCompose} />
      </header>

      <div className="thread-list__scroll">
        {loaded && threads.length === 0 && (
          <div className="thread-list__empty">
            <MailCheck size={36} strokeWidth={1.5} className="thread-list__empty-icon" />
            <div>You're all caught up</div>
          </div>
        )}
        {groupByDate(threads).map(([group, items]) => (
          <div key={group}>
            <div className="thread-list__group">{group}</div>
            {items.map((thread) => (
              <ThreadRow
                key={thread.id}
                thread={thread}
                selected={thread.id === selectedId}
                open={thread.id === openId}
                menuOpen={thread.id === menuThread?.id}
                onOpen={onOpen}
                onAction={onAction}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setMenu({ id: thread.id, x: event.clientX, y: event.clientY });
                }}
              />
            ))}
          </div>
        ))}
      </div>

      {menu && menuThread && (
        <ThreadContextMenu
          thread={menuThread}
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
