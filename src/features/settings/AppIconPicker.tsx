import buns from "@/assets/app-icons/buns.svg";
import classic from "@/assets/app-icons/classic.svg";
import curls from "@/assets/app-icons/curls.svg";
import ginger from "@/assets/app-icons/ginger.svg";
import glance from "@/assets/app-icons/glance.svg";
import glasses from "@/assets/app-icons/glasses.svg";
import letter from "@/assets/app-icons/letter.svg";
import minimal from "@/assets/app-icons/minimal.svg";
import night from "@/assets/app-icons/night.svg";
import { cx } from "@/lib/cx";
import { isMac } from "@/lib/keys";
import type { AppIcon } from "./appSettings";

const icons: [AppIcon, string, string][] = [
  ["classic", "Classic", classic],
  ["glance", "Side glance", glance],
  ["ginger", "Ginger", ginger],
  ["buns", "Space buns", buns],
  ["minimal", "Minimal", minimal],
  ["curls", "Curls", curls],
  ["glasses", "Glasses", glasses],
  ["night", "Night", night],
  ["letter", "Love letter", letter],
];

interface Props {
  value: AppIcon;
  onChange: (icon: AppIcon) => void;
}

export function AppIconPicker({ value, onChange }: Props) {
  return (
    <div className="settings__icons">
      <div className="settings__title">App icon</div>
      <div className="settings__detail">
        {isMac
          ? "Shown in the Dock, in notifications and at the top of the sidebar."
          : "Shown on the taskbar, in the tray and at the top of the sidebar."}
      </div>
      <div className="settings__icon-list" role="radiogroup" aria-label="App icon">
        {icons.map(([icon, name, image]) => (
          <button
            key={icon}
            type="button"
            role="radio"
            aria-checked={icon === value}
            aria-label={name}
            title={name}
            className={cx(icon === value && "is-active")}
            onClick={() => onChange(icon)}
          >
            <img src={image} alt="" />
          </button>
        ))}
      </div>
    </div>
  );
}
