import { invoke, isTauri } from "@tauri-apps/api/core";
import { isMac } from "./keys";

export function printPage() {
  if (isTauri() && isMac) invoke("print_page");
  else window.print();
}
