import { invoke } from "@tauri-apps/api/core";
import type { Account } from "@/types/mail";

export interface Session {
  configured: boolean;
  accounts: Account[];
  signedOut: Account[];
}

export const getSession = () => invoke<Session>("get_session");

export const signIn = () => invoke<Account>("sign_in");

export const removeAccount = (account: string) => invoke("remove_account", { account });
