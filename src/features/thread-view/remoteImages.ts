const storageKey = "remoteImages";

export const loadsRemoteImages = () => localStorage.getItem(storageKey) === "always";

export function setLoadsRemoteImages(always: boolean) {
  if (always) localStorage.setItem(storageKey, "always");
  else localStorage.removeItem(storageKey);
}
