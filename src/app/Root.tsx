import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useState } from "react";
import { createDesktopBackend } from "@/features/accounts/desktopBackend";
import { getSession } from "@/features/accounts/session";
import { createDemoBackend } from "@/features/demo/demoBackend";
import type { MailBackend } from "@/features/mailbox/backend";
import { MailboxProvider } from "@/features/mailbox/MailboxProvider";
import { SignIn } from "@/features/onboarding/SignIn";
import { accountSetup } from "@/features/accounts/session";
import { showWelcome } from "@/features/onboarding/welcomeFlag";
import type { Account } from "@/types/mail";
import { App } from "./App";

type Phase =
  | { name: "loading" }
  | { name: "waiting" }
  | { name: "signedOut"; configured: boolean; signedOut: Account[] }
  | { name: "ready"; backend: MailBackend };

async function currentPhase(): Promise<Phase> {
  if (!isTauri()) return { name: "ready", backend: createDemoBackend() };
  const session = await getSession();
  if (session.accounts.length) return { name: "ready", backend: createDesktopBackend(session) };
  if (session.waiting.length) return { name: "waiting" };
  return { name: "signedOut", configured: session.configured, signedOut: session.signedOut };
}

export function Root() {
  const [phase, setPhase] = useState<Phase>({ name: "loading" });

  const reload = useCallback(() => {
    currentPhase().then(setPhase);
  }, []);

  useEffect(reload, [reload]);

  useEffect(() => {
    if (!isTauri()) return;
    const unlisten = listen("accounts-changed", reload);
    return () => {
      unlisten.then((stop) => stop());
    };
  }, [reload]);

  switch (phase.name) {
    case "loading":
      return null;
    case "waiting":
      return (
        <main className="sign-in">
          <p>Opening your mail…</p>
        </main>
      );
    case "signedOut":
      return (
        <SignIn
          setup={accountSetup(phase.configured)}
          signedOut={phase.signedOut}
          onSignedIn={() => {
            showWelcome();
            reload();
          }}
          onDemo={() => setPhase({ name: "ready", backend: createDemoBackend(undefined, reload) })}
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
