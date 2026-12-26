import { Channel, invoke } from "@tauri-apps/api/core";
import type { Account, AccountDetails, ImapLogin, Servers } from "@/types/mail";

export interface Session {
  configured: boolean;
  accounts: Account[];
  signedOut: Account[];
  waiting: Account[];
}

export interface AccountSetup {
  google: boolean;
  signIn: (email: string) => Promise<Account>;
  addImap: (login: ImapLogin, onSignedIn: () => void) => Promise<Account>;
  cancel: () => void;
  mailHosts: (email: string) => Promise<string[]>;
  findServers: (email: string, mailHosts: string[]) => Promise<Servers | null>;
}

export const getSession = () => invoke<Session>("get_session");

const createSetup = (google: boolean): AccountSetup => ({
  google,
  signIn: (email) => invoke("sign_in", { email }),
  addImap: (login, onSignedIn) => {
    const channel = new Channel<null>();
    channel.onmessage = onSignedIn;
    return invoke("add_imap_account", { ...login, onSignedIn: channel });
  },
  cancel: () => {
    invoke("cancel_sign_in");
  },
  mailHosts: (email) => invoke("mail_hosts", { email }),
  findServers: (email, mailHosts) => invoke("find_servers", { email, mailHosts }),
});

const withGoogle = createSetup(true);
const withoutGoogle = createSetup(false);

export const accountSetup = (google: boolean) => (google ? withGoogle : withoutGoogle);

export const accountDetails = (account: string) =>
  invoke<AccountDetails>("account_details", { account });

export const updateAccount = ({ id, name, label, notify }: Account) =>
  invoke<void>("update_account", { account: id, name, label, notify });

export const removeAccount = (account: string) => invoke<void>("remove_account", { account });
