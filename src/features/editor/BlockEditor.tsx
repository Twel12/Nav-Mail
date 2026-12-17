import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { cx } from "@/lib/cx";
import {
  type Block,
  type Edit,
  type Focus,
  applyMarkdownShortcut,
  backspaceAtStart,
  convertBlock,
  listNumber,
  nearestEditable,
  splitBlock,
  updateBlock,
} from "./blocks";
import { getCaret, isCaretCollapsed, setCaret } from "./caret";
import { type BlockCommand, blockPlaceholders, filterCommands } from "./commands";
import { Editable } from "./Editable";
import { removeSlashQuery, slashQuery, slashTriggered } from "./slash";
import { SlashMenu } from "./SlashMenu";
import "./BlockEditor.css";

const menuHeight = 340;

interface Slash {
  blockId: string;
  start: number;
  query: string;
  index: number;
  top: number;
  left: number;
}

interface Props {
  blocks: Block[];
  onChange: (blocks: Block[]) => void;
  placeholder: string;
  autoFocus?: boolean;
}

export function BlockEditor({ blocks, onChange, placeholder, autoFocus }: Props) {
  const elements = useRef(new Map<string, HTMLDivElement>());
  const pendingFocus = useRef<Focus | null>(autoFocus ? { id: blocks[0].id, offset: 0 } : null);
  const [slash, setSlash] = useState<Slash | null>(null);
  const commands = slash ? filterCommands(slash.query) : [];

  useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    const el = elements.current.get(target.id);
    if (el) setCaret(el, target.offset);
  });

  const apply = (edit: Edit) => {
    pendingFocus.current = edit.focus;
    onChange(edit.blocks);
  };

  const focusBlock = (block: Block | undefined, offset: (block: Block) => number) => {
    if (!block) return false;
    setCaret(elements.current.get(block.id)!, offset(block));
    return true;
  };

  const pickCommand = (index: number, command: BlockCommand) => {
    if (!slash) return;
    const text = removeSlashQuery(blocks[index].text, slash.start, slash.query);
    setSlash(null);
    apply(convertBlock(blocks, index, command.type, text, slash.start));
  };

  const trackSlash = (block: Block, el: HTMLDivElement, text: string) => {
    const caret = getCaret(el);
    if (slash?.blockId === block.id) {
      const query = slashQuery(text, slash.start, caret);
      setSlash(query === null ? null : { ...slash, query, index: 0 });
      return;
    }
    if (!slashTriggered(text, caret)) return;
    const rect = el.getBoundingClientRect();
    const fitsBelow = rect.bottom + menuHeight < window.innerHeight;
    setSlash({
      blockId: block.id,
      start: caret - 1,
      query: "",
      index: 0,
      left: rect.left,
      top: fitsBelow ? rect.bottom + 4 : rect.top - menuHeight,
    });
  };

  const handleInput = (index: number, el: HTMLDivElement) => {
    if (el.textContent === "" && el.childNodes.length) el.replaceChildren();
    const text = el.textContent ?? "";

    const shortcut = applyMarkdownShortcut(blocks, index, text);
    if (shortcut) {
      setSlash(null);
      apply(shortcut);
      return;
    }

    trackSlash(blocks[index], el, text);
    onChange(updateBlock(blocks, index, { text }));
  };

  const handleSlashKeys = (index: number, e: KeyboardEvent) => {
    if (!slash || slash.blockId !== blocks[index].id) return false;
    if (e.key === "Escape") {
      e.stopPropagation();
      setSlash(null);
      return true;
    }
    if (!commands.length) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const step = e.key === "ArrowDown" ? 1 : -1;
      setSlash({ ...slash, index: (slash.index + step + commands.length) % commands.length });
      return true;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      pickCommand(index, commands[slash.index]);
      return true;
    }
    return false;
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLDivElement>) => {
    const block = blocks[index];
    const el = e.currentTarget;

    if (handleSlashKeys(index, e)) {
      e.preventDefault();
      return;
    }

    if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      if (e.shiftKey || block.type === "code") document.execCommand("insertText", false, "\n");
      else apply(splitBlock(blocks, index, getCaret(el)));
      return;
    }

    if (!isCaretCollapsed()) return;
    const caret = getCaret(el);

    if (e.key === "Backspace" && caret === 0) {
      const edit = backspaceAtStart(blocks, index);
      if (edit) {
        e.preventDefault();
        apply(edit);
      }
      return;
    }

    if (e.key === "ArrowUp" && caret === 0) {
      if (focusBlock(nearestEditable(blocks, index, -1), (b) => b.text.length)) e.preventDefault();
      return;
    }

    if (e.key === "ArrowDown" && caret === block.text.length) {
      if (focusBlock(nearestEditable(blocks, index, 1), () => 0)) e.preventDefault();
    }
  };

  const slashIndex = slash ? blocks.findIndex((b) => b.id === slash.blockId) : -1;

  return (
    <div className="block-editor">
      {blocks.map((block, index) =>
        block.type === "divider" ? (
          <div key={block.id} className="block block--divider">
            <hr />
          </div>
        ) : (
          <div
            key={block.id}
            className={cx("block", `block--${block.type}`, block.checked && "is-checked")}
          >
            {block.type === "bullet" && <span className="block__marker">•</span>}
            {block.type === "numbered" && (
              <span className="block__marker">{listNumber(blocks, index)}.</span>
            )}
            {block.type === "todo" && (
              <input
                type="checkbox"
                className="block__check"
                checked={!!block.checked}
                onChange={() => onChange(updateBlock(blocks, index, { checked: !block.checked }))}
              />
            )}
            <Editable
              text={block.text}
              register={(el) =>
                el ? elements.current.set(block.id, el) : elements.current.delete(block.id)
              }
              className={cx(
                "block__text",
                (blocks.length === 1 || block.type !== "text") && "is-hinted",
              )}
              data-placeholder={blocks.length === 1 ? placeholder : blockPlaceholders[block.type]}
              onInput={(e) => handleInput(index, e.currentTarget)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              onBlur={() => setSlash(null)}
            />
          </div>
        ),
      )}

      {slash && (
        <SlashMenu
          commands={commands}
          activeIndex={slash.index}
          top={slash.top}
          left={slash.left}
          onPick={(command) => pickCommand(slashIndex, command)}
          onHover={(index) => setSlash({ ...slash, index })}
        />
      )}
    </div>
  );
}
