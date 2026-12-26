import { Button } from "@/components/Button";
import { LinkButton, ProblemBox, Replaces, StepHead, Who } from "./parts";
import type { Problem } from "./problems";

interface Props {
  email: string;
  again: boolean;
  replaces: boolean;
  problem?: Problem;
  onSignIn: () => void;
  onPassword: () => void;
  onBack: () => void;
}

export function GoogleStep({
  email,
  again,
  replaces,
  problem,
  onSignIn,
  onPassword,
  onBack,
}: Props) {
  return (
    <div className="add-account">
      <Who email={email} onBack={onBack} />
      <StepHead title={again ? "Sign in to Google again" : "Sign in with Google"}>
        {again
          ? "Google ended the connection to this account. Your mail on this computer is still here."
          : "Google opens in your browser and asks if Nav Mail can read and send your mail."}
      </StepHead>
      {problem && <ProblemBox problem={problem} />}
      {replaces && <Replaces />}
      <Button variant="primary" onClick={onSignIn} autoFocus>
        Continue with Google
      </Button>
      <LinkButton onClick={onPassword}>Use an app password instead</LinkButton>
    </div>
  );
}
