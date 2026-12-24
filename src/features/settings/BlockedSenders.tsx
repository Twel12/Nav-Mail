import { type FormEvent, useMemo, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { contacts } from "@/features/mailbox/selectors";
import { useMailbox } from "@/features/mailbox/useMailbox";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function BlockedSenders() {
  const { accounts, threads, blocked, blockAddress, unblock } = useMailbox();
  const [email, setEmail] = useState("");
  const [account, setAccount] = useState(accounts[0].id);
  const people = useMemo(
    () =>
      new Map(
        contacts(
          threads,
          accounts.map((a) => a.email),
        ).map((person) => [person.email.toLowerCase(), person]),
      ),
    [threads, accounts],
  );

  const address = email.trim().toLowerCase();
  const already = blocked.some((b) => b.account === account && b.email === address);
  const emailOf = (id: string) => accounts.find((a) => a.id === id)!.email;
  const sorted = [...blocked].sort((a, b) => a.email.localeCompare(b.email));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    blockAddress(account, address);
    setEmail("");
  };

  return (
    <section>
      <h2 className="settings__section">Blocked senders</h2>
      <p className="settings__note">
        New mail from blocked senders goes straight to Spam.
        {accounts.some((a) => a.kind.type === "imap") &&
          " For IMAP accounts, Nav Mail moves it when it syncs."}
      </p>
      <form className="settings__add" onSubmit={submit}>
        <input
          className="settings__input"
          type="email"
          placeholder="name@example.com"
          aria-label="Email address to block"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {accounts.length > 1 && (
          <select
            className="settings__input"
            aria-label="Account"
            value={account}
            onChange={(e) => setAccount(e.target.value)}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.email}
              </option>
            ))}
          </select>
        )}
        <Button type="submit" disabled={!emailPattern.test(address) || already}>
          Block
        </Button>
      </form>
      {sorted.length === 0 && <p className="settings__empty">You haven't blocked anyone.</p>}
      {sorted.map((sender) => {
        const name = people.get(sender.email)?.name;
        const known = name && name.toLowerCase() !== sender.email;
        const detail = [
          known && sender.email,
          accounts.length > 1 && `Blocked in ${emailOf(sender.account)}`,
        ].filter(Boolean);
        return (
          <div key={`${sender.account}:${sender.email}`} className="settings__row">
            <Avatar person={{ name: known ? name : sender.email, email: sender.email }} size={28} />
            <div className="settings__text">
              <div className="settings__title">{known ? name : sender.email}</div>
              {detail.length > 0 && <div className="settings__detail">{detail.join(" · ")}</div>}
            </div>
            <Button onClick={() => unblock(sender.account, sender.email)}>Unblock</Button>
          </div>
        );
      })}
    </section>
  );
}
