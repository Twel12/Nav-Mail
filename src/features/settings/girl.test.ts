import { expect, test } from "vitest";
import type { AppIcon } from "./appSettings";
import { girlImages } from "./girl";

const icons = Object.keys(import.meta.glob("../../assets/app-icons/*.svg")).map(
  (path) => path.split("/").at(-1)!.replace(".svg", "") as AppIcon,
);

test.each(icons)("%s has a girl with open and shut eyes", (icon) => {
  const { open, shut } = girlImages(icon);
  expect(open).toBeTruthy();
  expect(shut).toBeTruthy();
  expect(open).not.toBe(shut);
});
