import { createContext, useContext } from "react";
import type { Thread } from "@/types/mail";

export const CategoryContext = createContext<(thread: Thread) => void>(() => {});

export function usePickCategory() {
  return useContext(CategoryContext);
}
