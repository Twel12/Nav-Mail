import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useEffectEvent } from "react";

export type MenuCommand = "settings" | "compose" | "sync" | "search";

export function useAppMenu(commands: Record<MenuCommand, () => void>) {
  const run = useEffectEvent((command: MenuCommand) => commands[command]());

  useEffect(() => {
    if (!isTauri()) return;
    const unlisten = listen<MenuCommand>("menu", (event) => run(event.payload));
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);
}
