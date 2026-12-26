import { Search, Settings, SquarePen } from "lucide-react";
import { type CSSProperties, useMemo } from "react";
import { IconButton } from "@/components/IconButton";
import { cx } from "@/lib/cx";
import { keyLabel } from "@/lib/keys";
import { unreadCount } from "@/features/mailbox/selectors";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { viewSections } from "@/features/mailbox/views";
import type { View } from "@/types/mail";
import { SidebarAccount } from "./SidebarAccount";
import { SidebarItem } from "./SidebarItem";
import { SidebarResizer } from "./SidebarResizer";
import { useSidebarWidth } from "./useSidebarWidth";
import "./Sidebar.css";

interface Props {
  activeView: View;
  open: boolean;
  onSelectView: (view: View) => void;
  onCompose: () => void;
  onSearch: () => void;
  onOpenSettings: () => void;
  onOpenAccount: (account: string) => void;
  onClose: () => void;
}

export function Sidebar(props: Props) {
  const { activeView, open, onSelectView } = props;
  const mailbox = useMailbox();
  const [width, setWidth] = useSidebarWidth();
  const sections = useMemo(
    () =>
      viewSections(mailbox).map((section) => ({
        title: section.title,
        views: section.views.map((view) => ({
          view,
          unread: section.showUnread ? unreadCount(mailbox.threads, view) : 0,
        })),
      })),
    [mailbox],
  );

  return (
    <>
      {open && <div className="sidebar-scrim" onClick={props.onClose} />}
      <aside
        className={cx("sidebar", open && "is-open")}
        style={{ "--sidebar-width": `${width}px` } as CSSProperties}
      >
        <div className="sidebar__header" data-tauri-drag-region>
          Nav Mail
          <div className="sidebar__peek" />
        </div>

        <div className="sidebar__actions">
          <button type="button" className="sidebar__compose" onClick={props.onCompose}>
            <span className="sidebar-item__icon">
              <SquarePen size={16} />
            </span>
            <span className="sidebar-item__name">New message</span>
            <kbd>C</kbd>
          </button>
          <SidebarItem icon={<Search size={16} />} name="Search" onClick={props.onSearch}>
            <kbd>{keyLabel("mod+k")}</kbd>
          </SidebarItem>
        </div>

        <nav className="sidebar__scroll">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="sidebar__section">{section.title}</h2>
              {section.views.map(({ view, unread }) => (
                <SidebarItem
                  key={view.id}
                  icon={view.icon}
                  name={view.name}
                  active={view.id === activeView.id}
                  onClick={() => onSelectView(view)}
                >
                  {unread > 0 && <span className="sidebar-item__count">{unread}</span>}
                </SidebarItem>
              ))}
            </section>
          ))}
        </nav>

        <div className="sidebar__footer">
          <SidebarAccount onOpenAccount={props.onOpenAccount} />
          <IconButton icon={Settings} label="Settings" onClick={props.onOpenSettings} />
        </div>
        <SidebarResizer width={width} onResize={setWidth} />
      </aside>
    </>
  );
}
