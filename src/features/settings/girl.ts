import type { AppIcon } from "./appSettings";

const images = import.meta.glob<string>("../../assets/girls/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

export function girlImages(icon: AppIcon) {
  return {
    open: images[`../../assets/girls/${icon}.svg`],
    shut: images[`../../assets/girls/${icon}-shut.svg`],
  };
}

export function showGirl(icon: AppIcon) {
  const { open, shut } = girlImages(icon);
  const { style } = document.documentElement;
  style.setProperty("--girl", `url("${open}")`);
  style.setProperty("--girl-shut", `url("${shut}")`);
}
