import { useState } from "react";
import type { Layout } from "@/app/useLayout";
import {
  setUndoSendSeconds,
  undoSendChoices,
  undoSendSeconds,
  type UndoSendSeconds,
} from "@/features/mailbox/undoSend";
import type { ThemeChoice } from "@/features/theme/useTheme";
import { isLinux } from "@/lib/keys";
import chime from "@/assets/sounds/chime.wav";
import mail from "@/assets/sounds/mail.wav";
import subtle from "@/assets/sounds/subtle.wav";
import { AppIconPicker } from "./AppIconPicker";
import { type NotificationSound, useAppSettings } from "./appSettings";
import { Choice, Row, Switch } from "./controls";
import { DefaultMailApp } from "./DefaultMailApp";

const sounds: Partial<Record<NotificationSound, string>> = { subtle, chime, mail };

interface Props {
  themeChoice: ThemeChoice;
  layout: Layout;
  onThemeChoice: (choice: ThemeChoice) => void;
  onLayout: (layout: Layout) => void;
}

export function GeneralSection({ themeChoice, layout, onThemeChoice, onLayout }: Props) {
  const [app, updateApp] = useAppSettings();
  const [undoSeconds, setUndoSeconds] = useState(undoSendSeconds);

  const changeSound = (sound: NotificationSound) => {
    updateApp({ sound });
    if (sounds[sound]) new Audio(sounds[sound]).play();
  };

  const changeUndo = (value: string) => {
    const seconds = Number(value) as UndoSendSeconds;
    setUndoSendSeconds(seconds);
    setUndoSeconds(seconds);
  };

  return (
    <>
      <section>
        <h2 className="settings__section">Appearance</h2>
        <Row title="Theme" detail="System follows the light or dark setting of your computer.">
          <Choice
            label="Theme"
            value={themeChoice}
            options={[
              ["system", "System"],
              ["light", "Light"],
              ["dark", "Dark"],
            ]}
            onChange={onThemeChoice}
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
        {app && !isLinux && (
          <AppIconPicker value={app.icon} onChange={(icon) => updateApp({ icon })} />
        )}
      </section>

      <section>
        <h2 className="settings__section">Sending</h2>
        <Row title="Undo send" detail="How long you have to take a message back after sending it.">
          <Choice
            label="Undo send"
            value={String(undoSeconds)}
            options={undoSendChoices.map((seconds) => [
              String(seconds),
              seconds ? `${seconds} s` : "Off",
            ])}
            onChange={changeUndo}
          />
        </Row>
      </section>

      {app && (
        <section>
          <h2 className="settings__section">Desktop</h2>
          <DefaultMailApp />
          <Row
            title="New mail notifications"
            detail="Show a notification when mail arrives while Nav Mail is in the background."
          >
            <Switch
              label="New mail notifications"
              checked={app.notify}
              onChange={(notify) => updateApp({ notify })}
            />
          </Row>
          {app.notify && (
            <Row title="Sound" detail="Pick one to hear it.">
              <Choice
                label="Notification sound"
                value={app.sound}
                options={[
                  ["subtle", "Subtle"],
                  ["chime", "Chime"],
                  ["mail", "Mail"],
                  ["system", "System"],
                  ["off", "Off"],
                ]}
                onChange={changeSound}
              />
            </Row>
          )}
          <Row
            title="Keep running when closed"
            detail="Nav Mail stays in the menu bar and keeps checking for new mail."
          >
            <Switch
              label="Keep running when closed"
              checked={app.closeToTray}
              onChange={(closeToTray) => updateApp({ closeToTray })}
            />
          </Row>
        </section>
      )}
    </>
  );
}
