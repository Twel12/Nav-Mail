import { Check } from "lucide-react";
import { Button } from "@/components/Button";
import { LinkButton, Spinner, StepHead, Who } from "./parts";

interface BrowserProps {
  email: string;
  onReopen: () => void;
  onCancel: () => void;
}

export function BrowserStep({ email, onReopen, onCancel }: BrowserProps) {
  return (
    <div className="add-account">
      <StepHead title="Finish in your browser">
        Choose {email} and allow access. Nav Mail carries on by itself.
      </StepHead>
      <div className="add-account__waiting" role="status">
        <Spinner />
        Waiting for Google
      </div>
      <div className="add-account__pair">
        <Button className="add-account__outlined" onClick={onReopen}>
          Open it again
        </Button>
        <Button className="add-account__outlined" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function ConnectingStep({
  signedIn,
  onCancel,
}: {
  signedIn: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="add-account">
      <StepHead title="Connecting">This usually takes a few seconds.</StepHead>
      <ul className="add-account__progress" role="status">
        <li>
          {signedIn ? <Check size={16} /> : <Spinner />}
          {signedIn ? "Signed in, incoming mail works" : "Signing in"}
        </li>
        <li className={signedIn ? undefined : "is-next"}>
          {signedIn && <Spinner />}
          Checking that you can send
        </li>
      </ul>
      <Button className="add-account__outlined" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

interface UnsupportedProps {
  email: string;
  onBack: () => void;
  onDemo?: () => void;
}

export function UnsupportedStep({ email, onBack, onDemo }: UnsupportedProps) {
  return (
    <div className="add-account">
      <Who email={email} onBack={onBack} />
      <StepHead title="Outlook doesn't work here yet">
        This address uses Microsoft, which needs its own sign-in. Nav Mail doesn't have it yet.
      </StepHead>
      <Button variant="primary" onClick={onBack} autoFocus>
        Use another address
      </Button>
      {onDemo && <LinkButton onClick={onDemo}>Look around with sample mail</LinkButton>}
    </div>
  );
}
