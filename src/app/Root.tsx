import { isTauri } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { createDemoBackend } from "@/features/demo/demoBackend";
import { createGmailBackend } from "@/features/gmail/gmailBackend";
import { getSession } from "@/features/gmail/session";
import type { MailBackend } from "@/features/mailbox/backend";
import { MailboxProvider } from "@/features/mailbox/MailboxProvider";
import { SignIn } from "@/features/onboarding/SignIn";
import { App } from "./App";

type Phase =
  | { name: "loading" }
  | { name: "signedOut"; configured: boolean; reason?: string }
  | { name: "ready"; backend: MailBackend };

async function initialPhase(): Promise<Phase> {
  if (!isTauri()) return { name: "ready", backend: createDemoBackend() };
  const session = await getSession();
  if (session.account) return { name: "ready", backend: createGmailBackend(session.account) };
  return {
    name: "signedOut",
    configured: session.configured,
    reason: session.reason ?? undefined,
  };
}

export function Root() {
  const [phase, setPhase] = useState<Phase>({ name: "loading" });

  useEffect(() => {
    initialPhase().then(setPhase);
  }, []);

  const signedOut = useCallback(
    (reason?: string) => setPhase({ name: "signedOut", configured: true, reason }),
    [],
  );

  switch (phase.name) {
    case "loading":
      return null;
    case "signedOut":
      return (
        <SignIn
          configured={phase.configured}
          reason={phase.reason}
          onSignedIn={(account) =>
            setPhase({ name: "ready", backend: createGmailBackend(account) })
          }
          onDemo={() => setPhase({ name: "ready", backend: createDemoBackend() })}
        />
      );
    case "ready":
      return (
        <MailboxProvider
          key={phase.backend.account.email}
          backend={phase.backend}
          onSignedOut={signedOut}
        >
          <App />
        </MailboxProvider>
      );
  }
}
