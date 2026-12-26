import { AddAccount } from "@/features/accounts/add/AddAccount";
import type { AccountSetup } from "@/features/accounts/session";
import type { Account } from "@/types/mail";
import { PeekCard } from "./Peek";
import "./SignIn.css";

interface Props {
  setup: AccountSetup;
  signedOut: Account[];
  onSignedIn: () => void;
  onDemo: () => void;
}

export function SignIn({ setup, signedOut, onSignedIn, onDemo }: Props) {
  return (
    <main className="sign-in" data-tauri-drag-region>
      <PeekCard>
        <AddAccount
          setup={setup}
          accounts={[]}
          signedOut={signedOut}
          reconnect={signedOut[0] && { account: signedOut[0] }}
          onDone={onSignedIn}
          onDemo={onDemo}
        />
      </PeekCard>
      <p className="sign-in__promise">
        Your password and mail stay between this computer and your provider.
      </p>
    </main>
  );
}
