import { LoaderCircle } from "lucide-react";

export function FirstMail() {
  return (
    <div className="first-mail" role="status">
      <p>
        <LoaderCircle size={14} />
        Getting your mail
      </p>
      {Array.from({ length: 8 }, (_, row) => (
        <div key={row} className="first-mail__row">
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}
