import { invoke } from "@tauri-apps/api/core";
import type { Person } from "@/types/mail";

export interface Session {
  configured: boolean;
  account: Person | null;
  reason: string | null;
}

export const getSession = () => invoke<Session>("get_session");

export const signIn = () => invoke<Person>("sign_in");
