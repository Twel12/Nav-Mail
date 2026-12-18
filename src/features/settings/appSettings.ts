import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

export type NotificationSound = "subtle" | "chime" | "mail" | "system" | "off";

export interface AppSettings {
  closeToTray: boolean;
  notify: boolean;
  sound: NotificationSound;
}

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    if (isTauri()) invoke<AppSettings>("get_settings").then(setSettings);
  }, []);

  const update = (change: Partial<AppSettings>) => {
    if (!settings) return;
    const next = { ...settings, ...change };
    setSettings(next);
    invoke("set_settings", { settings: next }).catch(() => setSettings(settings));
  };

  return [settings, update] as const;
}
