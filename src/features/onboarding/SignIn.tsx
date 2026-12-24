import { Mail } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/Button";
import { ImapForm } from "@/features/accounts/ImapForm";
import { addImapAccount, signIn } from "@/features/accounts/session";
import { toCommandError } from "@/lib/errors";
import type { Account } from "@/types/mail";
import "./SignIn.css";

interface Props {
  configured: boolean;
  signedOut: Account[];
  onSignedIn: () => void;
  onDemo: () => void;
}

export function SignIn({ configured, signedOut, onSignedIn, onDemo }: Props) {
  const [waiting, setWaiting] = useState(false);
  const [imapForm, setImapForm] = useState(false);
  const [error, setError] = useState(
    signedOut.length
      ? `Sign in again to ${signedOut.map((account) => account.email).join(", ")}.`
      : undefined,
  );

  const start = () => {
    setWaiting(true);
    setError(undefined);
    signIn()
      .then(onSignedIn)
      .catch((e) => setError(toCommandError(e).message))
      .finally(() => setWaiting(false));
  };

  return (
    <main className="sign-in" data-tauri-drag-region>
      <div className="sign-in__card">
        <Mail size={44} strokeWidth={1.5} className="sign-in__logo" />
        <h1>Welcome to Nav Mail</h1>
        <p className="sign-in__lead">A calm, keyboard-first inbox. Connect your email to start.</p>

        {imapForm ? (
          <ImapForm
            onSubmit={(login) => addImapAccount(login).then(onSignedIn)}
            onCancel={() => setImapForm(false)}
          />
        ) : (
          <>
            {configured ? (
              <Button
                variant="primary"
                className="sign-in__primary"
                onClick={start}
                disabled={waiting}
              >
                {waiting ? "Finish signing in in your browser…" : "Continue with Google"}
              </Button>
            ) : (
              <p className="sign-in__note">
                Google sign-in isn't set up in this build. Add your Google OAuth client to{" "}
                <code>.env</code> and restart.
              </p>
            )}
            <Button onClick={() => setImapForm(true)}>Use another email provider</Button>
            <Button onClick={onDemo}>Explore the demo</Button>
            {error && <p className="sign-in__error">{error}</p>}
          </>
        )}
      </div>
    </main>
  );
}
