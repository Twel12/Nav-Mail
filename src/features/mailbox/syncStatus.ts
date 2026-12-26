import { createContext, useContext, useSyncExternalStore } from "react";
import type { SyncStatus } from "./backend";
import type { Mailbox } from "./mailboxContext";

const idle: SyncStatus = { state: "idle" };

export function createStatusStore() {
  let status = idle;
  const accounts = new Map<string, SyncStatus>();
  const listeners = new Set<() => void>();
  return {
    get: () => status,
    set: (next: SyncStatus) => {
      status = next;
      listeners.forEach((listener) => listener());
    },
    getAccount: (account: string) => accounts.get(account) ?? idle,
    setAccount: (account: string, next: SyncStatus) => {
      accounts.set(account, next);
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

function useStatusStore() {
  const store = useContext(SyncStatusContext);
  if (!store) throw new Error("sync status must be used inside <MailboxProvider>");
  return store;
}

export function useSyncStatus() {
  const store = useStatusStore();
  return useSyncExternalStore(store.subscribe, store.get);
}

export function useAccountStatus(account: string) {
  const store = useStatusStore();
  return useSyncExternalStore(store.subscribe, () => store.getAccount(account));
}

export function needsSignIn(status: SyncStatus) {
  return status.state === "error" && (status.kind === "auth" || status.kind === "permission");
}

export function useAccountToFix({ accounts, signedOut }: Pick<Mailbox, "accounts" | "signedOut">) {
  const store = useStatusStore();
  return useSyncExternalStore(
    store.subscribe,
    () => accounts.find(({ id }) => needsSignIn(store.getAccount(id))) ?? signedOut[0],
  );
}
