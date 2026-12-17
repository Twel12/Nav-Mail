import { useId, useMemo, useState } from "react";
import { contacts } from "@/features/mailbox/selectors";
import { useMailbox } from "@/features/mailbox/useMailbox";
import type { Recipients } from "@/types/mail";
import { RecipientInput } from "./RecipientInput";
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
  const { threads, accounts } = useMailbox();
  const people = useMemo(
    () =>
      contacts(
        threads,
        accounts.map((account) => account.email),
      ),
    [threads, accounts],
  );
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
          <RecipientInput
            id={`${id}-${field}`}
            value={value[field]}
            people={people}
            autoFocus={focused === field}
            onChange={(next) => onChange({ ...value, [field]: next })}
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
