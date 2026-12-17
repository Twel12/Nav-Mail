import { isTauri } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { createDesktopBackend } from "@/features/accounts/desktopBackend";
import { getSession } from "@/features/accounts/session";
import { createDemoBackend } from "@/features/demo/demoBackend";
import type { MailBackend } from "@/features/mailbox/backend";
import { MailboxProvider } from "@/features/mailbox/MailboxProvider";
import { SignIn } from "@/features/onboarding/SignIn";
import type { Account } from "@/types/mail";
import { App } from "./App";

type Phase =
  | { name: "loading" }
  | { name: "signedOut"; configured: boolean; signedOut: Account[] }
  | { name: "ready"; backend: MailBackend };

async function currentPhase(): Promise<Phase> {
  if (!isTauri()) return { name: "ready", backend: createDemoBackend() };
  const session = await getSession();
  if (session.accounts.length) return { name: "ready", backend: createDesktopBackend(session) };
  return { name: "signedOut", configured: session.configured, signedOut: session.signedOut };
}

export function Root() {
  const [phase, setPhase] = useState<Phase>({ name: "loading" });

  const reload = useCallback(() => {
    currentPhase().then(setPhase);
  }, []);

  useEffect(reload, [reload]);

  switch (phase.name) {
    case "loading":
      return null;
    case "signedOut":
      return (
        <SignIn
          configured={phase.configured}
          signedOut={phase.signedOut}
          onSignedIn={reload}
          onDemo={() => setPhase({ name: "ready", backend: createDemoBackend() })}
        />
      );
    case "ready":
      return (
        <MailboxProvider
          key={phase.backend.accounts.map((account) => account.id).join()}
          backend={phase.backend}
          onAccountsChanged={reload}
        >
          <App />
        </MailboxProvider>
      );
  }
}
