import { type ReactNode, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Account } from "@/types/mail";

function AccountRow({ account, children }: { account: Account; children: ReactNode }) {
  return (
    <div className="settings__row">
      <Avatar person={account} size={32} />
      <div className="settings__text">
        <div className="settings__title">{account.name || account.email}</div>
        <div className="settings__detail">{account.email}</div>
      </div>
      {children}
    </div>
  );
}

export function AccountsSection() {
  const { accounts, signedOut, addAccount, removeAccount } = useMailbox();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string>();

  const add = () => {
    setAdding(true);
    addAccount!().finally(() => setAdding(false));
  };

  return (
    <section>
      <h2 className="settings__section">Accounts</h2>
      {accounts.map((account) => (
        <AccountRow key={account.id} account={account}>
          {removeAccount &&
            (removing === account.id ? (
              <>
                <Button onClick={() => setRemoving(undefined)}>Keep</Button>
                <Button className="settings__danger" onClick={() => removeAccount(account.id)}>
                  Remove
                </Button>
              </>
            ) : (
              <Button onClick={() => setRemoving(account.id)}>Remove</Button>
            ))}
        </AccountRow>
      ))}
      {signedOut.map((account) => (
        <AccountRow key={account.id} account={account}>
          <span className="settings__detail">Signed out</span>
          {addAccount && (
            <Button onClick={add} disabled={adding}>
              Sign in
            </Button>
          )}
        </AccountRow>
      ))}
      {addAccount && (
        <div className="settings__actions">
          <Button onClick={add} disabled={adding}>
            {adding ? "Finish signing in in your browser…" : "Add Google account"}
          </Button>
        </div>
      )}
    </section>
  );
}
