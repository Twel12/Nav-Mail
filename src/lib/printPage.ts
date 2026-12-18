import { invoke, isTauri } from "@tauri-apps/api/core";

export function printPage() {
  if (isTauri() && /Macintosh/.test(navigator.userAgent)) invoke("print_page");
  else window.print();
}
