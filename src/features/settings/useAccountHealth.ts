import { useEffect, useState } from "react";
import { needsSignIn, useAccountStatus } from "@/features/mailbox/syncStatus";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { formatPastTime } from "@/lib/format";
import type { Account, AccountDetails } from "@/types/mail";

const REFRESH = 30_000;

export type AccountState = "ok" | "syncing" | "failed" | "signedOut";

export function useAccountHealth(account: Account) {
  const { accountDetails, signedOut } = useMailbox();
  const status = useAccountStatus(account.id);
  const [details, setDetails] = useState<AccountDetails>();

  useEffect(() => {
    let current = true;
    const load = () =>
      accountDetails(account.id).then(
        (next) => current && setDetails(next),
        () => {},
      );
    load();
    const timer = setInterval(load, REFRESH);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [account.id, accountDetails, status]);

  const out = needsSignIn(status) || signedOut.some(({ id }) => id === account.id);
  const state: AccountState = out
    ? "signedOut"
    : status.state === "error"
      ? "failed"
      : status.state === "syncing"
        ? "syncing"
        : "ok";
  const checked = details?.checkedAt ? formatPastTime(details.checkedAt) : undefined;
  const summary = {
    ok: checked ? `Up to date, checked ${checked.toLowerCase()}` : "Up to date",
    syncing: "Checking for new mail",
    failed: "Couldn't check for new mail",
    signedOut: "Needs you to sign in again",
  }[state];
  const message = status.state === "error" ? status.message : undefined;
  return { details, state, checked, summary, message };
}
