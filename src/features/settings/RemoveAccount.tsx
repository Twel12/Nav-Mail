import { useState } from "react";
import { Button } from "@/components/Button";
import { formatSize } from "@/lib/format";
import type { Account } from "@/types/mail";
import { AccountHead } from "./AccountPage";
import { useAccountHealth } from "./useAccountHealth";

interface Props {
  account: Account;
  onKeep: () => void;
  onRemove: () => Promise<void>;
}

const count = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

export function RemoveAccount({ account, onKeep, onRemove }: Props) {
  const { details } = useAccountHealth(account);
  const [removing, setRemoving] = useState(false);

  return (
    <div className="account">
      <AccountHead
        account={account}
        title={`Remove ${account.label || account.email}?`}
        onBack={onKeep}
      />
      <p className="account__text">
        Your mail stays with your provider, and you can add this account again any time. These only
        exist on this computer and will be deleted:
      </p>
      {details && (
        <ul className="account__losses">
          {details.scheduled > 0 && (
            <li>
              <strong>{count(details.scheduled, "scheduled message")}</strong>, which won't be sent
            </li>
          )}
          {details.queued > 0 && (
            <li>
              <strong>{count(details.queued, "change")}</strong> your provider hasn't received yet
            </li>
          )}
          <li>Snoozes and reminders for this account</li>
          <li>
            The saved copy of {count(details.conversations, "conversation")} (
            {formatSize(details.size)})
          </li>
        </ul>
      )}
      <div className="account__confirm">
        <Button className="accounts__button" onClick={onKeep} autoFocus>
          Keep account
        </Button>
        <Button
          className="account__delete"
          disabled={removing}
          onClick={() => {
            setRemoving(true);
            onRemove();
          }}
        >
          Remove account
        </Button>
      </div>
    </div>
  );
}
