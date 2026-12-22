import { CircleAlert, RefreshCw, WifiOff } from "lucide-react";
import { useSyncStatus } from "@/features/mailbox/syncStatus";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { useOnline } from "@/hooks/useOnline";
import { cx } from "@/lib/cx";
import { SidebarItem } from "./SidebarItem";

const labels = {
  idle: "Up to date",
  syncing: "Syncing…",
  error: "Sync failed, retry",
  offline: "Offline",
};

const icons = { idle: RefreshCw, syncing: RefreshCw, error: CircleAlert, offline: WifiOff };

export function SyncStatusItem() {
  const { sync } = useMailbox();
  const status = useSyncStatus();
  const online = useOnline();
  const unreachable = status.state === "error" && status.kind === "network";
  const state = !online || unreachable ? "offline" : status.state;
  const Icon = icons[state];

  return (
    <div
      className={cx("sync-status", `sync-status--${state}`)}
      title={status.state === "error" ? status.message : undefined}
    >
      <SidebarItem icon={<Icon size={16} />} name={labels[state]} onClick={sync} />
    </div>
  );
}
