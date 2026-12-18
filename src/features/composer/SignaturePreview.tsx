import { signatureFor } from "@/features/mailbox/signatures";
import "./SignaturePreview.css";

export function SignaturePreview({ account }: { account: string }) {
  const signature = signatureFor(account).trim();
  if (!signature) return null;
  return (
    <div className="signature-preview" aria-label="Signature">
      {signature}
    </div>
  );
}
