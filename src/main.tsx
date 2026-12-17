import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/tokens.css";
import "@/styles/colors.css";
import "@/styles/base.css";
import { App } from "@/app/App";
import { createDemoBackend } from "@/features/demo/demoBackend";
import { MailboxProvider } from "@/features/mailbox/MailboxProvider";

if ("__TAURI_INTERNALS__" in window && /Macintosh/.test(navigator.userAgent)) {
  document.documentElement.classList.add("mac-titlebar");
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MailboxProvider backend={createDemoBackend()} onSignedOut={() => {}}>
      <App />
    </MailboxProvider>
  </StrictMode>,
);
