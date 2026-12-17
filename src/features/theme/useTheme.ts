import { useEffect, useState } from "react";

export type Theme = "light" | "dark";
export type ThemeChoice = Theme | "system";

const storageKey = "theme";
const darkQuery = "(prefers-color-scheme: dark)";

function savedChoice(): ThemeChoice {
  const saved = localStorage.getItem(storageKey);
  return saved === "light" || saved === "dark" ? saved : "system";
}

function useSystemTheme(): Theme {
  const [dark, setDark] = useState(() => matchMedia(darkQuery).matches);

  useEffect(() => {
    const query = matchMedia(darkQuery);
    const update = () => setDark(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return dark ? "dark" : "light";
}

export function useTheme() {
  const [choice, setChoice] = useState(savedChoice);
  const system = useSystemTheme();
  const theme = choice === "system" ? system : choice;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const choose = (next: ThemeChoice) => {
    if (next === "system") localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, next);
    setChoice(next);
  };

  const toggleTheme = () => choose(theme === "dark" ? "light" : "dark");

  return { theme, choice, setChoice: choose, toggleTheme };
}
