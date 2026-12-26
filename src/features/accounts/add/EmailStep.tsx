import { type FormEvent, useState } from "react";
import { Button } from "@/components/Button";
import { useOnline } from "@/hooks/useOnline";
import { planFor } from "../providers";
import { LinkButton, StepHead } from "./parts";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Props {
  email: string;
  taken: string[];
  onEmail: (email: string) => void;
  onContinue: (email: string) => Promise<void>;
  onExit?: () => void;
  onDemo?: () => void;
}

export function EmailStep({ email, taken, onEmail, onContinue, onExit, onDemo }: Props) {
  const [looking, setLooking] = useState(false);
  const online = useOnline();
  const address = email.trim();
  const added = taken.some((other) => other.toLowerCase() === address.toLowerCase());
  const { provider, kind } = planFor(address);
  const problem = added
    ? "You've already added this address."
    : online
      ? undefined
      : "You're offline. Connect to the internet to add an account.";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setLooking(true);
    onContinue(address).finally(() => setLooking(false));
  };

  return (
    <form className="add-account" onSubmit={submit}>
      <StepHead title="What's your email address?">
        {onExit ? "Nav Mail works out the rest." : "It's all Nav Mail needs to get started."}
      </StepHead>
      <label className="add-account__field">
        <span>Email</span>
        <span className="add-account__email">
          <input
            type="email"
            value={email}
            onChange={(e) => onEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            spellCheck={false}
            disabled={looking}
            autoFocus
          />
          <span>{kind === "microsoft" ? "Outlook" : provider?.name}</span>
        </span>
      </label>
      {problem && <p className="add-account__warning">{problem}</p>}
      <Button
        type="submit"
        variant="primary"
        disabled={!emailPattern.test(address) || !!problem || looking}
      >
        {looking ? "Finding your mail server…" : "Continue"}
      </Button>
      {onDemo && <LinkButton onClick={onDemo}>Look around with sample mail first</LinkButton>}
      {onExit && <LinkButton onClick={onExit}>Cancel</LinkButton>}
    </form>
  );
}
