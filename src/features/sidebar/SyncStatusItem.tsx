import { CircleAlert, RefreshCw } from "lucide-react";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { cx } from "@/lib/cx";
import { SidebarItem } from "./SidebarItem";

const labels = {
  idle: "Up to date",
  syncing: "Syncing…",
  error: "Sync failed, retry",
};

export function SyncStatusItem() {
  const { status, sync } = useMailbox();
  const Icon = status.state === "error" ? CircleAlert : RefreshCw;

  return (
    <div
      className={cx("sync-status", `sync-status--${status.state}`)}
      title={status.state === "error" ? status.message : undefined}
    >
      <SidebarItem icon={<Icon size={16} />} name={labels[status.state]} onClick={sync} />
    </div>
  );
}
