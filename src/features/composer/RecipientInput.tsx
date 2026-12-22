import { type KeyboardEvent, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { recipientSuggestions } from "@/features/mailbox/selectors";
import { completeAddress } from "@/lib/addresses";
import { cx } from "@/lib/cx";
import { isComposing } from "@/lib/keys";
import type { Person } from "@/types/mail";

interface Props {
  id: string;
  value: string;
  people: Person[];
  autoFocus: boolean;
  onChange: (value: string) => void;
}

export function RecipientInput({ id, value, people, autoFocus, onChange }: Props) {
  const [focused, setFocused] = useState(autoFocus);
  const [dismissed, setDismissed] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const options = focused && !dismissed ? recipientSuggestions(people, value) : [];
  const active = Math.min(highlight, options.length - 1);
  const listId = `${id}-suggestions`;

  const change = (next: string) => {
    onChange(next);
    setDismissed(false);
    setHighlight(0);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (isComposing(e) || !options.length || e.metaKey || e.ctrlKey) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setHighlight((active + step + options.length) % options.length);
    } else if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
      e.preventDefault();
      change(completeAddress(value, options[active]));
    } else if (e.key === "Escape") {
      e.stopPropagation();
      setDismissed(true);
    }
  };

  return (
    <div className="recipients__input">
      <input
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={options.length > 0}
        aria-controls={listId}
        aria-activedescendant={options.length ? `${listId}-${active}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => change(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={onKeyDown}
        placeholder="Name or email"
      />
      {options.length > 0 && (
        <ul id={listId} role="listbox" className="recipients__suggestions">
          {options.map((person, index) => (
            <li
              key={person.email}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={cx("recipients__suggestion", index === active && "is-active")}
              onMouseDown={(e) => {
                e.preventDefault();
                change(completeAddress(value, person));
              }}
              onMouseEnter={() => setHighlight(index)}
            >
              <Avatar person={person} size={22} />
              <span className="recipients__name">{person.name || person.email}</span>
              {person.name && person.name !== person.email && (
                <span className="recipients__email">{person.email}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
