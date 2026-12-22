import { useSignature } from "@/features/mailbox/signatures";
import "./SignaturePreview.css";

export function SignaturePreview({ account }: { account: string }) {
  const { text, html } = useSignature(account);
  if (!html) return null;
  return (
    <div className="signature-preview" aria-label="Signature">
      {text || "Gmail signature (image)"}
    </div>
  );
}
