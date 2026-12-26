import { useEffect, useRef, useState } from "react";
import { moveSignature } from "@/features/mailbox/signatures";
import { toCommandError } from "@/lib/errors";
import type { Account, ImapLogin } from "@/types/mail";
import { findPlan, type Plan, planFor } from "../providers";
import type { AccountSetup } from "../session";
import { EmailStep } from "./EmailStep";
import { GoogleStep } from "./GoogleStep";
import { PasswordStep } from "./PasswordStep";
import { connectProblem, googleProblem, type Problem } from "./problems";
import { BrowserStep, ConnectingStep, UnsupportedStep } from "./steps";
import "./AddAccount.css";

type Step =
  | { name: "email" }
  | { name: "google"; plan: Plan; problem?: Problem }
  | { name: "browser"; plan: Plan }
  | { name: "password"; plan: Plan; login?: ImapLogin; problem?: Problem; servers?: boolean }
  | { name: "connecting"; plan: Plan; login: ImapLogin; signedIn: boolean }
  | { name: "unsupported"; plan: Plan };

export interface Reconnect {
  account: Account;
  how?: "password" | "servers";
}

interface Props {
  setup: AccountSetup;
  accounts: Account[];
  signedOut: Account[];
  reconnect?: Reconnect;
  onDone: () => void;
  onExit?: () => void;
  onDemo?: () => void;
}

function planOf({ email, kind }: Account): Plan {
  const plan = planFor(email);
  if (kind.type === "gmail") return { ...planFor(email, ["google.com"]), kind: "google" };
  const { imapHost, imapPort, smtpHost, smtpPort, username } = kind;
  const servers = { imapHost, imapPort, smtpHost, smtpPort, username };
  return { ...plan, kind: "password", servers, found: true };
}

function firstStep({ google }: AccountSetup, reconnect?: Reconnect): Step {
  if (!reconnect) return { name: "email" };
  const plan = planOf(reconnect.account);
  if (plan.kind === "google" && google && !reconnect.how) return { name: "google", plan };
  return { name: "password", plan, servers: reconnect.how === "servers" };
}

export function AddAccount({
  setup,
  accounts,
  signedOut,
  reconnect,
  onDone,
  onExit,
  onDemo,
}: Props) {
  const [step, setStep] = useState<Step>(() => firstStep(setup, reconnect));
  const [email, setEmail] = useState("");
  const attempt = useRef(0);

  useEffect(
    () => () => {
      attempt.current++;
      setup.cancel();
    },
    [setup],
  );

  const existing = (plan: Plan) =>
    [...accounts, ...signedOut].find((a) => a.email.toLowerCase() === plan.email.toLowerCase());

  const run = (
    work: Promise<Account>,
    before: Account | undefined,
    onError: (error: unknown) => void,
  ) => {
    const mine = ++attempt.current;
    work.then(
      (account) => {
        if (before && before.id !== account.id) moveSignature(before.id, account.id);
        onDone();
      },
      (error) => {
        if (mine === attempt.current) onError(error);
      },
    );
  };

  const cancel = (back: Step) => {
    attempt.current++;
    setup.cancel();
    setStep(back);
  };

  const signIn = (plan: Plan) => {
    setStep({ name: "browser", plan });
    run(setup.signIn(plan.email), existing(plan), (error) =>
      setStep({ name: "google", plan, problem: googleProblem(toCommandError(error)) }),
    );
  };

  const connect = (plan: Plan, login: ImapLogin) => {
    let signedIn = false;
    setStep({ name: "connecting", plan, login, signedIn });
    const work = setup.addImap(login, () => {
      signedIn = true;
      setStep((now) => (now.name === "connecting" ? { ...now, signedIn } : now));
    });
    run(work, existing(plan), (error) => {
      const problem = connectProblem(toCommandError(error), plan, login.servers.imapHost, signedIn);
      setStep({ name: "password", plan, login, problem });
    });
  };

  const choose = async (address: string) => {
    const mine = ++attempt.current;
    const plan = await findPlan(address, setup);
    if (mine !== attempt.current) return;
    if (plan.kind === "microsoft") setStep({ name: "unsupported", plan });
    else if (plan.kind === "google" && setup.google) setStep({ name: "google", plan });
    else setStep({ name: "password", plan });
  };

  const leave = () => (reconnect && onExit ? onExit() : setStep({ name: "email" }));

  switch (step.name) {
    case "email":
      return (
        <EmailStep
          email={email}
          taken={accounts.map((account) => account.email)}
          onEmail={setEmail}
          onContinue={choose}
          onExit={onExit}
          onDemo={onDemo}
        />
      );
    case "google":
      return (
        <GoogleStep
          email={step.plan.email}
          again={existing(step.plan)?.kind.type === "gmail"}
          replaces={existing(step.plan)?.kind.type === "imap"}
          problem={step.problem}
          onSignIn={() => signIn(step.plan)}
          onPassword={() => setStep({ name: "password", plan: step.plan })}
          onBack={leave}
        />
      );
    case "browser":
      return (
        <BrowserStep
          email={step.plan.email}
          onReopen={() => signIn(step.plan)}
          onCancel={() => cancel({ name: "google", plan: step.plan })}
        />
      );
    case "password": {
      const before = existing(step.plan);
      return (
        <PasswordStep
          plan={step.plan}
          login={step.login}
          savedName={before?.name}
          suggestedName={accounts[0]?.name}
          replaces={before?.kind.type === "gmail"}
          problem={step.problem}
          showServers={step.servers}
          onConnect={(login) => connect(step.plan, login)}
          onBack={
            step.plan.kind === "google" && setup.google && !reconnect
              ? () => setStep({ name: "google", plan: step.plan })
              : leave
          }
        />
      );
    }
    case "connecting":
      return (
        <ConnectingStep
          signedIn={step.signedIn}
          onCancel={() => cancel({ name: "password", plan: step.plan, login: step.login })}
        />
      );
    case "unsupported":
      return (
        <UnsupportedStep
          email={step.plan.email}
          onBack={() => setStep({ name: "email" })}
          onDemo={onDemo}
        />
      );
  }
}
