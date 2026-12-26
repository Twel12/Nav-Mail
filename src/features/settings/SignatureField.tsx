import { useState } from "react";
import { Button } from "@/components/Button";
import {
  followGmailSignature,
  ownSignature,
  setGmailSignature,
  setSignature,
  useSignature,
} from "@/features/mailbox/signatures";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { toCommandError } from "@/lib/errors";
import type { Account } from "@/types/mail";

export function SignatureField({ account }: { account: Account }) {
  const { gmailSignature } = useMailbox();
  const { text, html } = useSignature(account.id);
  const own = ownSignature(account.id);
  const gmail = account.kind.type === "gmail";
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState("");

  const switchToGmail = () => {
    setLoading(true);
    setNote("");
    gmailSignature(account.id)
      .then(
        (signature) => {
          setGmailSignature(account.id, signature);
          followGmailSignature(account.id);
        },
        (error) =>
          setNote(
            toCommandError(error).kind === "permission"
              ? "Nav Mail isn't allowed to read your Gmail settings. Remove this account and add it again to allow it."
              : "Couldn't load the signature from Gmail.",
          ),
      )
      .finally(() => setLoading(false));
  };

  return (
    <div className="account__signature">
      <textarea
        className="settings__input settings__textarea"
        aria-label="Signature"
        rows={3}
        autoFocus
        placeholder={
          gmail && own === undefined
            ? html
              ? "Your Gmail signature is an image"
              : "No signature in Gmail"
            : "No signature"
        }
        value={own ?? text}
        onChange={(e) => {
          setNote("");
          setSignature(account.id, e.target.value);
        }}
      />
      {note && <p className="settings__empty">{note}</p>}
      {!note && gmail && own === undefined && (
        <p className="settings__empty">Synced from Gmail. Typing here replaces it with your own.</p>
      )}
      {gmail && own !== undefined && (
        <Button onClick={switchToGmail} disabled={loading}>
          Use Gmail signature
        </Button>
      )}
    </div>
  );
}
