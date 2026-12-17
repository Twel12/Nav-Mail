import type { Layout } from "@/app/useLayout";
import type { ThemeChoice } from "@/features/theme/useTheme";
import { useAppSettings } from "./appSettings";
import { Choice, Row, Switch } from "./controls";

interface Props {
  themeChoice: ThemeChoice;
  layout: Layout;
  onThemeChoice: (choice: ThemeChoice) => void;
  onLayout: (layout: Layout) => void;
}

export function GeneralSection({ themeChoice, layout, onThemeChoice, onLayout }: Props) {
  const [app, updateApp] = useAppSettings();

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
      </section>

      {app && (
        <section>
          <h2 className="settings__section">Desktop</h2>
          <Row
            title="New mail notifications"
            detail="Show a notification when mail arrives while Mail is in the background."
          >
            <Switch
              label="New mail notifications"
              checked={app.notify}
              onChange={(notify) => updateApp({ notify })}
            />
          </Row>
          <Row
            title="Keep running when closed"
            detail="Mail stays in the menu bar and keeps checking for new mail."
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
