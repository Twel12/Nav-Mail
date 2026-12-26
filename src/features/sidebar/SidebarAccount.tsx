import { RefreshCw } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { useAccountToFix, useSyncStatus } from "@/features/mailbox/syncStatus";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { useOnline } from "@/hooks/useOnline";
import { cx } from "@/lib/cx";

export function SidebarAccount({ onOpenAccount }: { onOpenAccount: (account: string) => void }) {
  const mailbox = useMailbox();
  const { accounts, sync } = mailbox;
  const broken = useAccountToFix(mailbox);
  const status = useSyncStatus();
  const online = useOnline();
  const offline = !online || (status.state === "error" && status.kind === "network");
  const failed = status.state === "error" && !offline;

  return (
    <button
      type="button"
      className="sidebar__account"
      title={
        broken
          ? `${broken.email} needs you to sign in again`
          : status.state === "error"
            ? status.message
            : "Check for new mail"
      }
      onClick={() => (broken ? onOpenAccount(broken.id) : sync())}
    >
      <Avatar person={accounts[0]} size={24} />
      <span className="sidebar__account-text">
        <span className="sidebar__account-name">
          {accounts.length > 1
            ? "All accounts"
            : accounts[0].label || accounts[0].name || accounts[0].email}
        </span>
        {(offline || failed || broken) && (
          <span className={cx("sidebar__account-status", !offline && "is-error")}>
            {offline ? "Offline" : broken ? "Sign in again" : "Sync failed, retry"}
          </span>
        )}
      </span>
      {status.state === "syncing" && !offline && (
        <RefreshCw size={14} className="sidebar__syncing" aria-label="Syncing" />
      )}
    </button>
  );
}
