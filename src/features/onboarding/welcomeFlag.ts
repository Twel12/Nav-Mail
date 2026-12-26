const storageKey = "welcome";

export const showWelcome = () => localStorage.setItem(storageKey, "show");

export const hideWelcome = () => localStorage.removeItem(storageKey);

export const isWelcoming = () => localStorage.getItem(storageKey) !== null;
