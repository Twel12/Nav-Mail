import { invoke } from "@tauri-apps/api/core";
import { Check } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { Row } from "./controls";

export function DefaultMailApp() {
  const [isDefault, setIsDefault] = useState<boolean | null>(null);

  const check = useCallback(
    () => invoke<boolean | null>("default_mail_app").then(setIsDefault),
    [],
  );

  useEffect(() => {
    check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [check]);

  if (isDefault === null) return null;
  return (
    <Row
      title="Default email app"
      detail={
        isDefault
          ? "Email links from other apps and websites open in Nav Mail."
          : "Open email links from other apps and websites in Nav Mail."
      }
    >
      {isDefault ? (
        <span className="settings__status">
          <Check size={14} />
          Default
        </span>
      ) : (
        <Button onClick={() => invoke("make_default_mail_app").then(check)}>Make default</Button>
      )}
    </Row>
  );
}
