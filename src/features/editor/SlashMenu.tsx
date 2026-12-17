import { cx } from "@/lib/cx";
import type { BlockCommand } from "./commands";

interface Props {
  commands: BlockCommand[];
  activeIndex: number;
  top: number;
  left: number;
  onPick: (command: BlockCommand) => void;
  onHover: (index: number) => void;
}

export function SlashMenu({ commands, activeIndex, top, left, onPick, onHover }: Props) {
  return (
    <div className="slash-menu" style={{ top, left }} role="listbox">
      <div className="slash-menu__title">Basic blocks</div>
      {commands.length === 0 && <div className="slash-menu__empty">No results</div>}
      {commands.map((command, i) => (
        <button
          key={command.type}
          type="button"
          role="option"
          aria-selected={i === activeIndex}
          className={cx("slash-menu__item", i === activeIndex && "is-active")}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(command);
          }}
          onMouseEnter={() => onHover(i)}
        >
          <span className="slash-menu__icon">
            <command.icon size={18} />
          </span>
          <span>
            <div className="slash-menu__name">{command.name}</div>
            <div className="slash-menu__hint">{command.hint}</div>
          </span>
        </button>
      ))}
    </div>
  );
}
