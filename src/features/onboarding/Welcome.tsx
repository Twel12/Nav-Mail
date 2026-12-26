import { isTauri } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { Row } from "@/features/settings/controls";
import { DefaultMailApp } from "@/features/settings/DefaultMailApp";
import { keyLabel } from "@/lib/keys";
import { PeekCard } from "./Peek";
import { hideWelcome, isWelcoming } from "./welcomeFlag";
import "./Welcome.css";

export function Welcome({ onAddAccount }: { onAddAccount: () => void }) {
  const { leaveDemo } = useMailbox();
  const [shown, setShown] = useState(isWelcoming);

  if (leaveDemo) {
    return (
      <PeekCard>
        <div className="welcome">
          <h2>This is sample mail</h2>
          <p>Try anything you like. Nothing here is sent or saved.</p>
          <Button variant="primary" onClick={leaveDemo}>
            Add your own email
          </Button>
        </div>
      </PeekCard>
    );
  }
  if (!shown) return null;

  const dismiss = () => {
    hideWelcome();
    setShown(false);
  };

  return (
    <PeekCard>
      <div className="welcome">
        <IconButton icon={X} label="Close" className="welcome__close" onClick={dismiss} />
        <h2>You're in</h2>
        <p>Your newest mail comes first. You can start reading while the rest arrives.</p>
        {isTauri() && <DefaultMailApp />}
        <Row title="Another account" detail="See all your mail in one inbox.">
          <Button onClick={onAddAccount}>Add</Button>
        </Row>
        <p className="welcome__keys">
          <kbd>C</kbd> new message <kbd>{keyLabel("mod+k")}</kbd> search anything
        </p>
      </div>
    </PeekCard>
  );
}
