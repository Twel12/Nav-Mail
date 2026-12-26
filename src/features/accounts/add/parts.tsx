import { ArrowLeft, CircleAlert, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "@/components/IconButton";
import type { Problem } from "./problems";

export function StepHead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h1 className="add-account__title">{title}</h1>
      <p className="add-account__lead">{children}</p>
    </div>
  );
}

export function Who({ email, onBack }: { email: string; onBack: () => void }) {
  return (
    <div className="add-account__who">
      <IconButton icon={ArrowLeft} label="Back" onClick={onBack} />
      <span>{email}</span>
    </div>
  );
}

export function ProblemBox({ problem }: { problem: Problem }) {
  return (
    <div className="add-account__problem" role="alert">
      <CircleAlert size={17} />
      <div>
        <strong>{problem.title}</strong>
        <div>{problem.detail}</div>
      </div>
    </div>
  );
}

export function Replaces() {
  return (
    <p className="add-account__note">
      This replaces how the account is connected. Your mail downloads again, and scheduled messages,
      snoozes and reminders for it are cleared.
    </p>
  );
}

export function Spinner() {
  return <LoaderCircle size={16} className="add-account__spinner" />;
}

export function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="add-account__link" onClick={onClick}>
      {children}
    </button>
  );
}
