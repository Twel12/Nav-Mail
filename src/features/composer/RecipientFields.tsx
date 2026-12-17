import { useId, useState } from "react";
import type { Recipients } from "@/types/mail";
import "./RecipientFields.css";

type Field = keyof Recipients;

const labels: Record<Field, string> = { to: "To", cc: "Cc", bcc: "Bcc" };

interface Props {
  value: Recipients;
  onChange: (value: Recipients) => void;
  autoFocus?: boolean;
}

export function RecipientFields({ value, onChange, autoFocus = false }: Props) {
  const [shown, setShown] = useState<Field[]>(() =>
    (["to", "cc", "bcc"] as const).filter((field) => field === "to" || value[field] !== ""),
  );
  const [focused, setFocused] = useState<Field | null>(autoFocus ? "to" : null);
  const id = useId();
  const hidden = (["cc", "bcc"] as const).filter((field) => !shown.includes(field));

  const show = (field: Field) => {
    setShown((["to", "cc", "bcc"] as const).filter((f) => f === field || shown.includes(f)));
    setFocused(field);
  };

  return (
    <div className="recipients">
      {shown.map((field) => (
        <div key={field} className="recipients__field">
          <label htmlFor={`${id}-${field}`}>{labels[field]}</label>
          <input
            id={`${id}-${field}`}
            autoFocus={focused === field}
            value={value[field]}
            onChange={(e) => onChange({ ...value, [field]: e.target.value })}
            placeholder="Name or email"
          />
          {field === "to" &&
            hidden.map((other) => (
              <button
                key={other}
                type="button"
                className="recipients__toggle"
                onClick={() => show(other)}
              >
                {labels[other]}
              </button>
            ))}
        </div>
      ))}
    </div>
  );
}
