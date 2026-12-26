import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { AddAccount, type Reconnect } from "@/features/accounts/add/AddAccount";
import { sendFrom, setSendFrom } from "@/features/mailbox/sendFrom";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { cx } from "@/lib/cx";
import type { Account } from "@/types/mail";
import { AccountPage } from "./AccountPage";
import "./Accounts.css";
import { Row } from "./controls";
import { RemoveAccount } from "./RemoveAccount";
import { useAccountHealth } from "./useAccountHealth";

type Page =
  | { name: "list" }
  | { name: "account"; id: string }
  | { name: "remove"; id: string }
  | { name: "add"; reconnect?: Reconnect };

function AccountRow({ account, onOpen }: { account: Account; onOpen: () => void }) {
  const { details, state, summary } = useAccountHealth(account);
  return (
    <button type="button" className="accounts__row" onClick={onOpen}>
      <Avatar person={account} size={34} />
      <span className="accounts__text">
        <span className="accounts__name">
          <strong>{account.label || account.email}</strong>
          {account.label && <span>{account.email}</span>}
        </span>
        <span className={cx("accounts__status", `is-${state}`)}>{summary}</span>
        {details && (
          <span className="accounts__info">
            {details.conversations.toLocaleString()} conversations on this computer
          </span>
        )}
      </span>
      <ChevronRight size={16} />
    </button>
  );
}

function SendFrom() {
  const { accounts } = useMailbox();
  const [from, setFrom] = useState(() => sendFrom(accounts));
  return (
    <Row title="Send new mail from" detail="Replies always use the account the mail came to.">
      <select
        className="settings__input accounts__from"
        aria-label="Send new mail from"
        value={from}
        onChange={(e) => {
          setSendFrom(e.target.value);
          setFrom(e.target.value);
        }}
      >
        {accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.label || account.email}
          </option>
        ))}
      </select>
    </Row>
  );
}

interface Props {
  account?: string;
  adding?: boolean;
}

export function AccountsSection({ account: opened, adding }: Props) {
  const mailbox = useMailbox();
  const { accounts, signedOut, setup, removeAccount, leaveDemo } = mailbox;
  const [page, setPage] = useState<Page>(
    adding ? { name: "add" } : opened ? { name: "account", id: opened } : { name: "list" },
  );
  const all = [...accounts, ...signedOut];
  const list = () => setPage({ name: "list" });
  const shown = "id" in page ? all.find((account) => account.id === page.id) : undefined;

  if (page.name === "add" && setup) {
    const { reconnect } = page;
    return (
      <div className="accounts__add">
        <AddAccount
          setup={setup}
          accounts={accounts}
          signedOut={signedOut}
          reconnect={reconnect}
          onDone={() => {
            list();
            mailbox.accountsChanged();
          }}
          onExit={reconnect ? () => setPage({ name: "account", id: reconnect.account.id }) : list}
        />
      </div>
    );
  }
  if (page.name === "remove" && shown && removeAccount) {
    return (
      <RemoveAccount
        account={shown}
        onKeep={() => setPage({ name: "account", id: shown.id })}
        onRemove={() => removeAccount(shown.id).then(list)}
      />
    );
  }
  if (page.name === "account" && shown) {
    return (
      <AccountPage
        key={shown.id}
        account={shown}
        onBack={list}
        onReconnect={
          setup && ((how) => setPage({ name: "add", reconnect: { account: shown, how } }))
        }
        onRemove={removeAccount && (() => setPage({ name: "remove", id: shown.id }))}
      />
    );
  }

  return (
    <section>
      <div className="accounts__head">
        <h2>Your accounts</h2>
        {setup && (
          <Button className="accounts__button" onClick={() => setPage({ name: "add" })}>
            <Plus size={15} />
            Add account
          </Button>
        )}
        {leaveDemo && (
          <Button className="accounts__button" onClick={leaveDemo}>
            Add your own email
          </Button>
        )}
      </div>
      <div className="accounts__list">
        {all.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            onOpen={() => setPage({ name: "account", id: account.id })}
          />
        ))}
      </div>
      {accounts.length > 1 && <SendFrom />}
    </section>
  );
}
