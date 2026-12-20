import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useEffectEvent } from "react";
import { onComposeMailto } from "@/lib/mailto";

export function useMailtoLinks(compose: (url: string) => void) {
  const open = useEffectEvent(compose);

  useEffect(() => {
    const stopComposing = onComposeMailto((url) => open(url));
    if (!isTauri()) return stopComposing;
    const take = () =>
      invoke<string[]>("take_mailto_links").then((links) => links.forEach((url) => open(url)));
    take();
    const unlisten = listen("mailto", take);
    return () => {
      stopComposing();
      unlisten.then((stop) => stop());
    };
  }, []);
}
