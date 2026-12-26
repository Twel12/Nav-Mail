import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { Button } from "@/components/Button";
import { openExternal } from "@/lib/openExternal";
import type { ImapLogin, Servers } from "@/types/mail";
import { type AppPassword, cleanPassword, type Plan } from "../providers";
import { LinkButton, ProblemBox, Replaces, StepHead, Who } from "./parts";
import type { Problem } from "./problems";

interface Props {
  plan: Plan;
  login?: ImapLogin;
  savedName?: string;
  suggestedName?: string;
  replaces: boolean;
  problem?: Problem;
  showServers?: boolean;
  onConnect: (login: ImapLogin) => void;
  onBack: () => void;
}

function AppPasswordSteps({ before, page, url, path }: AppPassword) {
  return (
    <ol className="add-account__steps">
      {before && <li>{before}</li>}
      <li>
        <span>
          Open{" "}
          <button type="button" onClick={() => openExternal(url)}>
            {page}
          </button>
          .
        </span>
      </li>
      {path && <li>{path}</li>}
      <li>Create one called Nav Mail and paste it here.</li>
    </ol>
  );
}

export function PasswordStep({
  plan,
  login,
  savedName,
  suggestedName,
  replaces,
  problem,
  showServers,
  onConnect,
  onBack,
}: Props) {
  const { provider, found } = plan;
  const appPassword = provider?.appPassword;
  const [name, setName] = useState(login?.name ?? savedName ?? suggestedName ?? "");
  const [password, setPassword] = useState(login?.password ?? "");
  const [servers, setServers] = useState<Servers>(login?.servers ?? plan.servers);
  const [open, setOpen] = useState(showServers || !found || !!problem?.servers);
  const [help, setHelp] = useState(!problem && !showServers);
  const ready = name.trim() && password && servers.imapHost && servers.smtpHost && servers.username;

  const edit = (field: keyof Servers) => (e: ChangeEvent<HTMLInputElement>) => {
    const value = field.endsWith("Port") ? Number(e.target.value) : e.target.value.trim();
    setServers({ ...servers, [field]: value });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onConnect({
      name: name.trim(),
      email: plan.email,
      password: cleanPassword(password, servers),
      servers,
    });
  };

  return (
    <form className="add-account" onSubmit={submit}>
      <Who email={plan.email} onBack={onBack} />
      {!found ? (
        <StepHead title="Where is your mail kept?">
          Nav Mail couldn't find the server for {plan.email.split("@")[1]}. Your provider's help
          page or IT team will know these.
        </StepHead>
      ) : showServers ? (
        <StepHead title="Server settings">
          Enter your {appPassword ? "app password" : "password"} again to save a change.
        </StepHead>
      ) : appPassword ? (
        <StepHead
          title={
            plan.kind === "google"
              ? "Use a Gmail app password"
              : `${provider.name} needs an app password`
          }
        >
          It's a separate password just for Nav Mail. Your normal one won't work here.
        </StepHead>
      ) : (
        <StepHead title="Enter your password">
          The one you use to read this mail anywhere else.
        </StepHead>
      )}
      {problem && <ProblemBox problem={problem} />}
      {help && appPassword && <AppPasswordSteps {...appPassword} />}
      {help && appPassword?.note && <p className="add-account__note">{appPassword.note}</p>}
      {replaces && <Replaces />}
      {savedName === undefined && (
        <label className="add-account__field">
          <span>Your name, as people see it on your mail</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            autoFocus={!name}
          />
        </label>
      )}
      {open && (
        <div className="add-account__servers">
          <label className="add-account__field">
            <span>Incoming server (IMAP)</span>
            <input
              value={servers.imapHost}
              onChange={edit("imapHost")}
              placeholder="imap.example.com"
              spellCheck={false}
            />
          </label>
          <label className="add-account__field">
            <span>Port</span>
            <input type="number" value={servers.imapPort} onChange={edit("imapPort")} />
          </label>
          <label className="add-account__field">
            <span>Outgoing server (SMTP)</span>
            <input
              value={servers.smtpHost}
              onChange={edit("smtpHost")}
              placeholder="smtp.example.com"
              spellCheck={false}
            />
          </label>
          <label className="add-account__field">
            <span>Port</span>
            <input type="number" value={servers.smtpPort} onChange={edit("smtpPort")} />
          </label>
          <label className="add-account__field add-account__wide">
            <span>Username</span>
            <input value={servers.username} onChange={edit("username")} spellCheck={false} />
          </label>
        </div>
      )}
      <label className="add-account__field">
        <span>{appPassword ? "App password" : "Password"}</span>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          autoFocus={!!name && found && !problem?.servers && !showServers}
          aria-invalid={problem && !problem.servers}
        />
      </label>
      {found && !open && (
        <button type="button" className="add-account__found" onClick={() => setOpen(true)}>
          <Check size={16} />
          <span>Found {servers.imapHost}</span>
          <ChevronRight size={15} />
        </button>
      )}
      {found && open && (
        <button type="button" className="add-account__found" onClick={() => setOpen(false)}>
          <span>Hide server settings</span>
          <ChevronDown size={15} />
        </button>
      )}
      <Button type="submit" variant="primary" disabled={!ready}>
        {problem ? "Try again" : "Connect"}
      </Button>
      {!help && appPassword && (
        <LinkButton onClick={() => setHelp(true)}>Show me how to make one</LinkButton>
      )}
    </form>
  );
}
