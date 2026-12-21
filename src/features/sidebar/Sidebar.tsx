import { Moon, Search, Settings, SquarePen, Sun } from "lucide-react";
import type { CSSProperties } from "react";
import { Avatar } from "@/components/Avatar";
import { IconButton } from "@/components/IconButton";
import { cx } from "@/lib/cx";
import { keyLabel } from "@/lib/keys";
import { unreadCount } from "@/features/mailbox/selectors";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { viewSections } from "@/features/mailbox/views";
import type { Theme } from "@/features/theme/useTheme";
import type { View } from "@/types/mail";
import { SidebarItem } from "./SidebarItem";
import { SidebarResizer } from "./SidebarResizer";
import { SyncStatusItem } from "./SyncStatusItem";
import { useSidebarWidth } from "./useSidebarWidth";
import "./Sidebar.css";

interface Props {
  activeView: View;
  open: boolean;
  theme: Theme;
  onSelectView: (view: View) => void;
  onCompose: () => void;
  onSearch: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function Sidebar(props: Props) {
  const { activeView, open, theme, onSelectView } = props;
  const mailbox = useMailbox();
  const { accounts, threads } = mailbox;
  const [width, setWidth] = useSidebarWidth();

  return (
    <>
      {open && <div className="sidebar-scrim" onClick={props.onClose} />}
      <aside
        className={cx("sidebar", open && "is-open")}
        style={{ "--sidebar-width": `${width}px` } as CSSProperties}
      >
        <div className="sidebar__header" data-tauri-drag-region>
          <div className="sidebar__account" data-tauri-drag-region>
            <Avatar person={accounts[0]} size={22} />
            <span className="sidebar__account-name">
              {accounts.length > 1 ? "All accounts" : accounts[0].name || accounts[0].email}
            </span>
          </div>
          <IconButton
            icon={SquarePen}
            iconSize={17}
            label="New message (C)"
            onClick={props.onCompose}
          />
        </div>

        <nav className="sidebar__scroll">
          <SidebarItem icon={<Search size={16} />} name="Search" onClick={props.onSearch}>
            <kbd>{keyLabel("mod+k")}</kbd>
          </SidebarItem>

          {viewSections(mailbox).map((section) => (
            <section key={section.title}>
              <h2 className="sidebar__section">{section.title}</h2>
              {section.views.map((view) => {
                const unread = section.showUnread ? unreadCount(threads, view) : 0;
                return (
                  <SidebarItem
                    key={view.id}
                    icon={view.icon}
                    name={view.name}
                    active={view.id === activeView.id}
                    onClick={() => onSelectView(view)}
                  >
                    {unread > 0 && <span className="sidebar-item__count">{unread}</span>}
                  </SidebarItem>
                );
              })}
            </section>
          ))}
        </nav>

        <div className="sidebar__footer">
          <SyncStatusItem />
          <SidebarItem
            icon={theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            name={theme === "dark" ? "Light mode" : "Dark mode"}
            onClick={props.onToggleTheme}
          />
          <SidebarItem
            icon={<Settings size={16} />}
            name="Settings"
            onClick={props.onOpenSettings}
          />
        </div>
        <SidebarResizer width={width} onResize={setWidth} />
      </aside>
    </>
  );
}
