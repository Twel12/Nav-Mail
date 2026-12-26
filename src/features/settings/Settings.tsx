import { type LucideIcon, Shield, SlidersHorizontal, Users, X } from "lucide-react";
import { useState } from "react";
import type { Layout } from "@/app/useLayout";
import { IconButton } from "@/components/IconButton";
import { Modal } from "@/components/Modal";
import { cx } from "@/lib/cx";
import type { ThemeChoice } from "@/features/theme/useTheme";
import { AccountsSection } from "./AccountsSection";
import { GeneralSection } from "./GeneralSection";
import { PrivacySection } from "./PrivacySection";
import "./Settings.css";

type Tab = "general" | "accounts" | "privacy";

const tabs: [Tab, string, LucideIcon][] = [
  ["general", "General", SlidersHorizontal],
  ["accounts", "Accounts", Users],
  ["privacy", "Privacy", Shield],
];

export interface SettingsPage {
  tab: Tab;
  account?: string;
  adding?: boolean;
}

interface Props {
  page: SettingsPage;
  themeChoice: ThemeChoice;
  layout: Layout;
  onThemeChoice: (choice: ThemeChoice) => void;
  onLayout: (layout: Layout) => void;
  onClose: () => void;
}

export function Settings({ page, themeChoice, layout, onThemeChoice, onLayout, onClose }: Props) {
  const [tab, setTab] = useState(page.tab);

  return (
    <Modal label="Settings" className="settings" fullscreenOnMobile onClose={onClose}>
      <header className="settings__header">
        <h1>Settings</h1>
        <IconButton icon={X} label="Close" autoFocus onClick={onClose} />
      </header>

      <div className="settings__layout">
        <nav className="settings__nav" aria-label="Settings sections">
          {tabs.map(([id, name, Icon]) => (
            <button
              key={id}
              type="button"
              className={cx("settings__tab", tab === id && "is-active")}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => setTab(id)}
            >
              <Icon size={16} />
              {name}
            </button>
          ))}
        </nav>
        <div className="settings__body">
          {tab === "general" && (
            <GeneralSection
              themeChoice={themeChoice}
              layout={layout}
              onThemeChoice={onThemeChoice}
              onLayout={onLayout}
            />
          )}
          {tab === "accounts" && <AccountsSection account={page.account} adding={page.adding} />}
          {tab === "privacy" && <PrivacySection />}
        </div>
      </div>
    </Modal>
  );
}
