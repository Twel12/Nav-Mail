import { ArrowLeft, CircleAlert } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import type { Reconnect } from "@/features/accounts/add/AddAccount";
import { planFor } from "@/features/accounts/providers";
import { useSignature } from "@/features/mailbox/signatures";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { formatSize } from "@/lib/format";
import type { Account } from "@/types/mail";
import { Switch } from "./controls";
import { SignatureField } from "./SignatureField";
import { useAccountHealth } from "./useAccountHealth";

export function AccountHead({
  account,
  title,
  onBack,
  children,
}: {
  account: Account;
  title: string;
  onBack: () => void;
  children?: ReactNode;
}) {
  return (
    <header className="account__head">
      <IconButton icon={ArrowLeft} label="Back" onClick={onBack} />
      <Avatar person={account} size={40} />
      <div className="account__who">
        <h2>{title}</h2>
        {title !== account.email && <div>{account.email}</div>}
      </div>
      {children}
    </header>
  );
}

function Line({ name, value, children }: { name: string; value: ReactNode; children?: ReactNode }) {
  return (
    <div className="account__line">
      <span className="account__key">{name}</span>
      <span className="account__value">{value}</span>
      {children}
    </div>
  );
}

interface EditableProps {
  name: string;
  value: string;
  empty: string;
  required?: boolean;
  onSave?: (value: string) => void;
}

function EditableLine({ name, value, empty, required, onSave }: EditableProps) {
  const [draft, setDraft] = useState<string>();
  if (draft === undefined || !onSave) {
    return (
      <Line name={name} value={value || <span className="account__empty">{empty}</span>}>
        {onSave && (
          <Button className="accounts__button" onClick={() => setDraft(value)}>
            Edit
          </Button>
        )}
      </Line>
    );
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave(draft.trim());
    setDraft(undefined);
  };
  return (
    <form className="account__line" onSubmit={submit}>
      <span className="account__key">{name}</span>
      <input
        className="settings__input"
        aria-label={name}
        value={draft}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          setDraft(undefined);
        }}
      />
      <Button type="submit" className="accounts__button" disabled={required && !draft.trim()}>
        Save
      </Button>
    </form>
  );
}

interface Props {
  account: Account;
  onBack: () => void;
  onReconnect?: (how?: Reconnect["how"]) => void;
  onRemove?: () => void;
}

export function AccountPage({ account, onBack, onReconnect, onRemove }: Props) {
  const { updateAccount, sync } = useMailbox();
  const { details, state, checked, summary, message } = useAccountHealth(account);
  const signature = useSignature(account.id);
  const [signing, setSigning] = useState(false);
  const { kind } = account;
  const google = kind.type === "gmail";
  const save = (change: Partial<Account>) => updateAccount?.({ ...account, ...change });
  const appPassword =
    kind.type === "imap" && planFor(account.email).provider?.appPassword !== undefined;
  const waiting = details?.queued
    ? ` ${details.queued} ${details.queued === 1 ? "change is" : "changes are"} waiting to reach your provider.`
    : "";

  return (
    <div className="account">
      <AccountHead account={account} title={account.label || account.email} onBack={onBack}>
        {state !== "signedOut" && (
          <Button className="accounts__button" onClick={sync} disabled={state === "syncing"}>
            {state === "syncing" ? "Checking…" : "Check now"}
          </Button>
        )}
      </AccountHead>

      {(state === "signedOut" || state === "failed") && (
        <div className="account__problem" role="alert">
          <CircleAlert size={17} />
          <div>
            <strong>{summary}</strong>
            <p>
              {state === "signedOut" ? `New mail has stopped.${waiting}` : `${message}.${waiting}`}
            </p>
            {state === "signedOut" && onReconnect && (
              <div className="account__fixes">
                <Button className="accounts__button" onClick={() => onReconnect()}>
                  {google ? "Sign in with Google" : "Enter the password again"}
                </Button>
                {google && (
                  <Button className="accounts__button" onClick={() => onReconnect("password")}>
                    Use an app password
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {details && (
        <dl className="account__facts">
          <div>
            <dt>Last checked</dt>
            <dd>{checked ?? "Not yet"}</dd>
          </div>
          <div>
            <dt>On this computer</dt>
            <dd>{details.conversations.toLocaleString()} conversations</dd>
          </div>
          <div>
            <dt>Space used</dt>
            <dd>{formatSize(details.size)}</dd>
          </div>
        </dl>
      )}

      <section>
        <h3>You</h3>
        <EditableLine
          name="Account label"
          value={account.label}
          empty="None, like Work or Personal"
          onSave={updateAccount && ((label) => save({ label }))}
        />
        <EditableLine
          name="Your name"
          value={account.name}
          empty="None"
          required
          onSave={updateAccount && ((name) => save({ name }))}
        />
        <Line
          name="Signature"
          value={
            signing ? (
              <SignatureField account={account} />
            ) : (
              signature.text.split("\n")[0] || (
                <span className="account__empty">{signature.html ? "An image" : "None"}</span>
              )
            )
          }
        >
          <Button className="accounts__button" onClick={() => setSigning(!signing)}>
            {signing ? "Done" : "Edit"}
          </Button>
        </Line>
        {updateAccount && (
          <Line name="Notifications" value="New mail in this account">
            <Switch
              label="Notifications for this account"
              checked={account.notify}
              onChange={(notify) => save({ notify })}
            />
          </Line>
        )}
      </section>

      <section>
        <h3>Connection</h3>
        <Line
          name="Signs in with"
          value={google ? "Google, in your browser" : appPassword ? "App password" : "Password"}
        >
          {!google && onReconnect && (
            <Button className="accounts__button" onClick={() => onReconnect("password")}>
              Change
            </Button>
          )}
        </Line>
        {kind.type === "imap" && (
          <>
            <Line name="Incoming mail" value={`${kind.imapHost}, port ${kind.imapPort}`} />
            <Line name="Outgoing mail" value={`${kind.smtpHost}, port ${kind.smtpPort}`}>
              {onReconnect && (
                <Button className="accounts__button" onClick={() => onReconnect("servers")}>
                  Edit servers
                </Button>
              )}
            </Line>
          </>
        )}
      </section>

      {onRemove && (
        <footer className="account__remove">
          <span>Your mail stays with your provider.</span>
          <Button className="accounts__button settings__danger" onClick={onRemove}>
            Remove account
          </Button>
        </footer>
      )}
    </div>
  );
}
