import { createContext, useContext, useSyncExternalStore } from "react";
import type { SyncStatus } from "./backend";

export function createStatusStore() {
  let status: SyncStatus = { state: "idle" };
  const listeners = new Set<() => void>();
  return {
    get: () => status,
    set: (next: SyncStatus) => {
      status = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type StatusStore = ReturnType<typeof createStatusStore>;

export const SyncStatusContext = createContext<StatusStore | null>(null);

export function useSyncStatus() {
  const store = useContext(SyncStatusContext);
  if (!store) throw new Error("useSyncStatus must be used inside <MailboxProvider>");
  return useSyncExternalStore(store.subscribe, store.get);
}
