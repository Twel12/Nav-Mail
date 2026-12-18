import { type ReactNode, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { ImapForm } from "@/features/accounts/ImapForm";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Account } from "@/types/mail";
import { Signatures } from "./Signatures";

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
  const { accounts, signedOut, addAccount, addImapAccount, removeAccount } = useMailbox();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const [imapForm, setImapForm] = useState(false);

  const add = () => {
    setAdding(true);
    addAccount!().finally(() => setAdding(false));
  };

  return (
    <>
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
            {account.kind.type === "gmail" && addAccount && (
              <Button onClick={add} disabled={adding}>
                Sign in
              </Button>
            )}
            {account.kind.type === "imap" && addImapAccount && (
              <Button onClick={() => setImapForm(true)}>Sign in</Button>
            )}
          </AccountRow>
        ))}
        {imapForm && addImapAccount ? (
          <div className="settings__actions">
            <ImapForm onSubmit={addImapAccount} onCancel={() => setImapForm(false)} />
          </div>
        ) : (
          <div className="settings__actions">
            {addAccount && (
              <Button onClick={add} disabled={adding}>
                {adding ? "Finish signing in in your browser…" : "Add Google account"}
              </Button>
            )}
            {addImapAccount && <Button onClick={() => setImapForm(true)}>Add other account</Button>}
          </div>
        )}
      </section>
      <Signatures />
    </>
  );
}
