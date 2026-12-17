import { useEffect, useState } from "react";

export type Theme = "light" | "dark";

const storageKey = "theme";

function initialTheme(): Theme {
  const saved = localStorage.getItem(storageKey);
  if (saved === "light" || saved === "dark") return saved;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function useTheme() {
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const changeTheme = (next: Theme) => {
    localStorage.setItem(storageKey, next);
    setTheme(next);
  };

  const toggleTheme = () => changeTheme(theme === "dark" ? "light" : "dark");

  return { theme, setTheme: changeTheme, toggleTheme };
}
