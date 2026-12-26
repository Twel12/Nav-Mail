import { ChevronDown, ChevronRight } from "lucide-react";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { Button } from "@/components/Button";
import { toCommandError } from "@/lib/errors";
import { openExternal } from "@/lib/openExternal";
import type { ImapLogin, Person, Servers } from "@/types/mail";
import { cleanPassword, setupFor } from "./providers";
import "./ImapForm.css";

interface Props {
  onSubmit: (login: ImapLogin) => Promise<unknown>;
  onCancel: () => void;
  account?: Person;
}

export function ImapForm({ onSubmit, onCancel, account }: Props) {
  const [name, setName] = useState(account?.name ?? "");
  const [email, setEmail] = useState(account?.email ?? "");
  const [password, setPassword] = useState("");
  const [custom, setCustom] = useState<Servers>();
  const [showServers, setShowServers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const setup = setupFor(email);
  const servers = custom ?? setup.servers;
  const ready = name.trim() && email.trim() && password && !setup.unsupported;

  const edit = (field: keyof Servers) => (e: ChangeEvent<HTMLInputElement>) => {
    const value = field.endsWith("Port") ? Number(e.target.value) : e.target.value;
    setCustom({ ...servers, [field]: value });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    onSubmit({
      name: name.trim(),
      email: email.trim(),
      password: cleanPassword(password, servers),
      servers,
    })
      .catch((e) => setError(toCommandError(e).message))
      .finally(() => setBusy(false));
  };

  return (
    <form className="imap-form" onSubmit={submit}>
      <label className="imap-form__field">
        <span>Name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          autoComplete="name"
          autoFocus
        />
      </label>
      <label className="imap-form__field">
        <span>Email</span>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
        />
      </label>
      <label className="imap-form__field">
        <span>Password</span>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
      </label>
      {setup.hint && <p className="imap-form__hint">{setup.hint}</p>}
      {setup.link && (
        <button
          type="button"
          className="imap-form__link"
          onClick={() => openExternal(setup.link!.url)}
        >
          {setup.link.label}
        </button>
      )}

      <button
        type="button"
        className="imap-form__toggle"
        onClick={() => setShowServers(!showServers)}
        aria-expanded={showServers}
      >
        {showServers ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        Server settings
      </button>
      {showServers && (
        <div className="imap-form__servers">
          <label className="imap-form__field">
            <span>IMAP server</span>
            <input value={servers.imapHost} onChange={edit("imapHost")} />
          </label>
          <label className="imap-form__field imap-form__port">
            <span>Port</span>
            <input type="number" value={servers.imapPort} onChange={edit("imapPort")} />
          </label>
          <label className="imap-form__field">
            <span>SMTP server</span>
            <input value={servers.smtpHost} onChange={edit("smtpHost")} />
          </label>
          <label className="imap-form__field imap-form__port">
            <span>Port</span>
            <input type="number" value={servers.smtpPort} onChange={edit("smtpPort")} />
          </label>
          <label className="imap-form__field imap-form__wide">
            <span>Username</span>
            <input value={servers.username} onChange={edit("username")} />
          </label>
        </div>
      )}

      {error && <p className="imap-form__error">{error}</p>}
      <div className="imap-form__actions">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={!ready || busy}>
          {busy ? "Connecting…" : "Add account"}
        </Button>
      </div>
    </form>
  );
}
