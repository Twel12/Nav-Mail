import { isTauri } from "@tauri-apps/api/core";
import { LucideProvider } from "lucide-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/tokens.css";
import "@/styles/colors.css";
import "@/styles/base.css";
import "@/styles/print.css";
import { Root } from "@/app/Root";
import { TextMenu } from "@/components/TextMenu";
import { isMac } from "@/lib/keys";

if (isTauri() && isMac) {
  document.documentElement.classList.add("mac-titlebar");
}

for (const type of ["dragover", "drop"]) {
  window.addEventListener(type, (e) => {
    if ((e as DragEvent).dataTransfer?.types.includes("Files")) e.preventDefault();
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LucideProvider strokeWidth={1.5} absoluteStrokeWidth>
      <Root />
      <TextMenu />
    </LucideProvider>
  </StrictMode>,
);
