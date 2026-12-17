import { X } from "lucide-react";
import type { ReactNode } from "react";
import type { Layout } from "@/app/useLayout";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { Modal } from "@/components/Modal";
import { cx } from "@/lib/cx";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Theme } from "@/features/theme/useTheme";
import { useAppSettings } from "./appSettings";
import "./Settings.css";

interface Props {
  theme: Theme;
  layout: Layout;
  onTheme: (theme: Theme) => void;
  onLayout: (layout: Layout) => void;
  onClose: () => void;
}

interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}

function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <div className="settings__choice" role="radiogroup" aria-label={label}>
      {options.map(([option, name]) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          className={cx(option === value && "is-active")}
          onClick={() => onChange(option)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

function Row({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return (
    <div className="settings__row">
      <div className="settings__text">
        <div className="settings__title">{title}</div>
        {detail && <div className="settings__detail">{detail}</div>}
      </div>
      {children}
    </div>
  );
}

export function Settings({ theme, layout, onTheme, onLayout, onClose }: Props) {
  const { account, blocked, unblock, signOut } = useMailbox();
  const [app, updateApp] = useAppSettings();

  return (
    <Modal label="Settings" className="settings" fullscreenOnMobile onClose={onClose}>
      <header className="settings__header">
        <h1>Settings</h1>
        <IconButton icon={X} label="Close" autoFocus onClick={onClose} />
      </header>

      <div className="settings__body">
        <section>
          <h2 className="settings__section">General</h2>
          <Row title="Appearance">
            <Choice
              label="Appearance"
              value={theme}
              options={[
                ["light", "Light"],
                ["dark", "Dark"],
              ]}
              onChange={onTheme}
            />
          </Row>
          <Row title="Layout" detail="Show the open email beside the list, or on its own.">
            <Choice
              label="Layout"
              value={layout}
              options={[
                ["split", "Split"],
                ["full", "Full width"],
              ]}
              onChange={onLayout}
            />
          </Row>
          {app && (
            <Row
              title="Keep running when closed"
              detail="Mail stays in the menu bar and keeps checking for new mail."
            >
              <input
                type="checkbox"
                role="switch"
                className="settings__switch"
                aria-label="Keep running when closed"
                checked={app.closeToTray}
                onChange={(e) => updateApp({ closeToTray: e.target.checked })}
              />
            </Row>
          )}
        </section>

        <section>
          <h2 className="settings__section">Account</h2>
          <div className="settings__row">
            <Avatar person={account} size={32} />
            <div className="settings__text">
              <div className="settings__title">{account.name}</div>
              <div className="settings__detail">{account.email}</div>
            </div>
            {signOut && <Button onClick={signOut}>Sign out</Button>}
          </div>
        </section>

        <section>
          <h2 className="settings__section">Blocked senders</h2>
          {blocked.length === 0 && (
            <p className="settings__empty">Mail from people you block goes straight to spam.</p>
          )}
          {blocked.map((email) => (
            <Row key={email} title={email}>
              <Button onClick={() => unblock(email)}>Unblock</Button>
            </Row>
          ))}
        </section>
      </div>
    </Modal>
  );
}
