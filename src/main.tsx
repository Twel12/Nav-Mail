import { isTauri } from "@tauri-apps/api/core";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/tokens.css";
import "@/styles/colors.css";
import "@/styles/base.css";
import { Root } from "@/app/Root";
import { blockDefaultContextMenu } from "@/lib/contextMenu";

if (isTauri()) {
  blockDefaultContextMenu(document);
  if (/Macintosh/.test(navigator.userAgent)) document.documentElement.classList.add("mac-titlebar");
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
