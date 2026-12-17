import { useState } from "react";
import type { Thread } from "@/types/mail";
import { neighbor } from "./selectors";
import type { ThreadAction } from "./threadActions";

export function useThreadNavigation(threads: Thread[], markRead: (id: string) => void) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const openThread = threads.find((thread) => thread.id === openId);
  const current = openThread ?? threads.find((thread) => thread.id === selectedId);

  const open = (id: string) => {
    setSelectedId(id);
    setOpenId(id);
    markRead(id);
  };

  const close = () => setOpenId(null);

  const reset = () => {
    setSelectedId(null);
    setOpenId(null);
  };

  const go = (id: string) => (openId ? open(id) : setSelectedId(id));

  const step = (direction: 1 | -1) => {
    const index = threads.findIndex((thread) => thread.id === current?.id);
    const next = threads[Math.max(0, Math.min(threads.length - 1, index + direction))];
    if (next) go(next.id);
  };

  const runAction = (thread: Thread, action: ThreadAction) => {
    const next = neighbor(threads, thread.id);
    action.run();
    if (!action.removes || thread.id !== current?.id) return;
    if (next) go(next.id);
    else reset();
  };

  return { selectedId, openId, openThread, current, open, close, reset, step, runAction };
}
