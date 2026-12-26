import type { Account } from "@/types/mail";

const storageKey = "sendFrom";

export function sendFrom(accounts: Account[]) {
  const saved = localStorage.getItem(storageKey);
  return (accounts.find((account) => account.id === saved) ?? accounts[0]).id;
}

export function setSendFrom(account: string) {
  localStorage.setItem(storageKey, account);
}
