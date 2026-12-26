import type { CommandError } from "@/lib/errors";
import type { Plan } from "../providers";

export interface Problem {
  title: string;
  detail: string;
  servers?: boolean;
}

export function connectProblem(
  { kind, message }: CommandError,
  { provider }: Plan,
  imapHost: string,
  signedIn: boolean,
): Problem {
  if (signedIn) {
    return {
      title: "Incoming mail works, but sending doesn't",
      detail: `Check the outgoing server. It said: ${message}`,
      servers: true,
    };
  }
  if (kind === "auth") {
    return {
      title: `${provider?.name ?? "The mail server"} didn't accept that password`,
      detail: provider?.appPassword
        ? "Check that it's the app password, not the one you normally sign in with."
        : "Check the password. Some providers need an app password, or need IMAP turned on first.",
    };
  }
  return {
    title: `Couldn't connect to ${imapHost}`,
    detail: provider ? `Check your connection and try again. ${message}` : message,
    servers: !provider,
  };
}

export function googleProblem({ message }: CommandError): Problem {
  if (message.includes("access_denied")) {
    return {
      title: "Google didn't give Nav Mail access",
      detail: "Try again and allow access, or use an app password instead.",
    };
  }
  if (message.includes("timed out")) {
    return { title: "That took too long", detail: "Try again and finish in the browser." };
  }
  return { title: "Google sign-in didn't finish", detail: message };
}
