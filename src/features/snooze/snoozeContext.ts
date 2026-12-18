import { createContext, useContext } from "react";
import type { Thread } from "@/types/mail";

export const SnoozeContext = createContext<(threads: Thread[]) => void>(() => {});

export function usePickSnooze() {
  return useContext(SnoozeContext);
}
