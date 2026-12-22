import { useSignature } from "@/features/mailbox/signatures";
import "./SignaturePreview.css";

export function SignaturePreview({ account }: { account: string }) {
  const { text } = useSignature(account);
  if (!text) return null;
  return (
    <div className="signature-preview" aria-label="Signature">
      {text}
    </div>
  );
}
