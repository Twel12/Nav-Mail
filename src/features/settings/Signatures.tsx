import { useState } from "react";
import { Button } from "@/components/Button";
import { setSignature, signatureFor } from "@/features/mailbox/signatures";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Account } from "@/types/mail";

function SignatureField({ account }: { account: Account }) {
  const { gmailSignature } = useMailbox();
  const [signature, setValue] = useState(() => signatureFor(account.id));
  const [importing, setImporting] = useState(false);
  const [note, setNote] = useState("");

  const change = (value: string) => {
    setSignature(account.id, value);
    setValue(value);
  };

  const importFromGmail = () => {
    setImporting(true);
    setNote("");
    gmailSignature(account.id)
      .then(
        (found) => (found ? change(found) : setNote("Gmail has no signature for this account.")),
        () => setNote("Couldn't load the signature from Gmail."),
      )
      .finally(() => setImporting(false));
  };

  return (
    <div className="settings__signature">
      <div className="settings__signature-head">
        <label className="settings__title" htmlFor={`signature-${account.id}`}>
          {account.email}
        </label>
        {account.kind.type === "gmail" && (
          <Button onClick={importFromGmail} disabled={importing}>
            Use Gmail signature
          </Button>
        )}
      </div>
      <textarea
        id={`signature-${account.id}`}
        className="settings__input settings__textarea"
        rows={3}
        placeholder="No signature"
        value={signature}
        onChange={(e) => change(e.target.value)}
      />
      {note && <p className="settings__empty">{note}</p>}
    </div>
  );
}

export function Signatures() {
  const { accounts } = useMailbox();

  return (
    <section>
      <h2 className="settings__section">Signatures</h2>
      <p className="settings__note">Added below what you write when you send from each account.</p>
      {accounts.map((account) => (
        <SignatureField key={account.id} account={account} />
      ))}
    </section>
  );
}
