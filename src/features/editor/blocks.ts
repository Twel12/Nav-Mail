import { escapeHtml } from "@/lib/emailHtml";

export type BlockType =
  "text" | "h1" | "h2" | "bullet" | "numbered" | "todo" | "quote" | "code" | "divider";

export interface Block {
  id: string;
  type: BlockType;
  text: string;
  checked?: boolean;
}

export interface Focus {
  id: string;
  offset: number;
}

export interface Edit {
  blocks: Block[];
  focus: Focus;
}

const listTypes: BlockType[] = ["bullet", "numbered", "todo"];

const markdownShortcuts: [string, BlockType][] = [
  ["## ", "h2"],
  ["# ", "h1"],
  ["- ", "bullet"],
  ["* ", "bullet"],
  ["1. ", "numbered"],
  ["[] ", "todo"],
  ["> ", "quote"],
  ["```", "code"],
];

export function newBlock(type: BlockType = "text", text = ""): Block {
  return { id: crypto.randomUUID(), type, text };
}

function replace(blocks: Block[], index: number, remove: number, ...insert: Block[]) {
  const next = [...blocks];
  next.splice(index, remove, ...insert);
  return next;
}

export function updateBlock(blocks: Block[], index: number, change: Partial<Block>) {
  return replace(blocks, index, 1, { ...blocks[index], ...change });
}

export function applyMarkdownShortcut(blocks: Block[], index: number, text: string): Edit | null {
  const block = blocks[index];
  if (block.type !== "text") return null;
  const match = markdownShortcuts.find(([prefix]) => text.startsWith(prefix));
  if (!match) return null;
  const [prefix, type] = match;
  return {
    blocks: updateBlock(blocks, index, { type, text: text.slice(prefix.length) }),
    focus: { id: block.id, offset: 0 },
  };
}

export function splitBlock(blocks: Block[], index: number, caret: number): Edit {
  const block = blocks[index];
  const isList = listTypes.includes(block.type);
  if (isList && block.text === "") {
    return {
      blocks: updateBlock(blocks, index, { type: "text", checked: false }),
      focus: { id: block.id, offset: 0 },
    };
  }
  const next = newBlock(isList ? block.type : "text", block.text.slice(caret));
  return {
    blocks: replace(blocks, index, 1, { ...block, text: block.text.slice(0, caret) }, next),
    focus: { id: next.id, offset: 0 },
  };
}

export function backspaceAtStart(blocks: Block[], index: number): Edit | null {
  const block = blocks[index];
  if (block.type !== "text") {
    return {
      blocks: updateBlock(blocks, index, { type: "text", checked: false }),
      focus: { id: block.id, offset: 0 },
    };
  }
  const prev = blocks[index - 1];
  if (!prev) return null;
  if (prev.type === "divider") {
    return { blocks: replace(blocks, index - 1, 1), focus: { id: block.id, offset: 0 } };
  }
  return {
    blocks: replace(blocks, index - 1, 2, { ...prev, text: prev.text + block.text }),
    focus: { id: prev.id, offset: prev.text.length },
  };
}

export function convertBlock(
  blocks: Block[],
  index: number,
  type: BlockType,
  text: string,
  caret: number,
): Edit {
  const block = blocks[index];
  if (type !== "divider") {
    return {
      blocks: updateBlock(blocks, index, { type, text }),
      focus: { id: block.id, offset: caret },
    };
  }
  const after = newBlock();
  const kept = text ? [{ ...block, text }] : [];
  return {
    blocks: replace(blocks, index, 1, ...kept, newBlock("divider"), after),
    focus: { id: after.id, offset: 0 },
  };
}

export function toggleBlockType(
  blocks: Block[],
  index: number,
  type: BlockType,
  caret: number,
): Edit {
  const block = blocks[index];
  return convertBlock(blocks, index, block.type === type ? "text" : type, block.text, caret);
}

export function nearestEditable(blocks: Block[], index: number, direction: 1 | -1) {
  for (let i = index + direction; i >= 0 && i < blocks.length; i += direction) {
    if (blocks[i].type !== "divider") return blocks[i];
  }
}

export function listNumber(blocks: Block[], index: number) {
  let number = 0;
  for (let i = index; i >= 0 && blocks[i].type === "numbered"; i--) number++;
  return number;
}

export function blocksToText(blocks: Block[]) {
  return blocks
    .map((block, index) => {
      switch (block.type) {
        case "bullet":
          return `• ${block.text}`;
        case "numbered":
          return `${listNumber(blocks, index)}. ${block.text}`;
        case "todo":
          return `${block.checked ? "☑" : "☐"} ${block.text}`;
        case "quote":
          return `> ${block.text}`;
        case "divider":
          return "———";
        default:
          return block.text;
      }
    })
    .join("\n")
    .trim();
}

const textPrefixes: [RegExp, BlockType, boolean?][] = [
  [/^• /, "bullet"],
  [/^\d+\. /, "numbered"],
  [/^☐ /, "todo", false],
  [/^☑ /, "todo", true],
  [/^> /, "quote"],
];

export function textToBlocks(text: string): Block[] {
  if (!text) return [newBlock()];
  return text.split(/\r?\n/).map((line) => {
    if (line === "———") return newBlock("divider");
    const match = textPrefixes.find(([prefix]) => prefix.test(line));
    if (!match) return newBlock("text", line);
    const [prefix, type, checked] = match;
    const block = newBlock(type, line.replace(prefix, ""));
    return checked === undefined ? block : { ...block, checked };
  });
}

const listTags: Partial<Record<BlockType, string>> = {
  bullet: "<ul>",
  numbered: "<ol>",
  todo: '<ul style="list-style:none;padding-left:0">',
};

function blockHtml(block: Block) {
  const text = escapeHtml(block.text).replace(/\n/g, "<br>");
  switch (block.type) {
    case "h1":
      return `<h1>${text}</h1>`;
    case "h2":
      return `<h2>${text}</h2>`;
    case "bullet":
    case "numbered":
      return `<li>${text}</li>`;
    case "todo":
      return `<li>${block.checked ? "☑" : "☐"} ${text}</li>`;
    case "quote":
      return `<blockquote style="margin:0 0 0 0.8ex;border-left:1px solid #ccc;padding-left:1ex">${text}</blockquote>`;
    case "code":
      return `<pre style="font-family:monospace;white-space:pre-wrap">${escapeHtml(block.text)}</pre>`;
    case "divider":
      return "<hr>";
    default:
      return `<div>${text || "<br>"}</div>`;
  }
}

function isBlank(block: Block) {
  return block.type === "text" && block.text.trim() === "";
}

export function blocksToHtml(blocks: Block[]) {
  const first = blocks.findIndex((block) => !isBlank(block));
  if (first === -1) return "";
  let last = blocks.length - 1;
  while (isBlank(blocks[last])) last--;
  const content = blocks.slice(first, last + 1);
  return content
    .map((block, i) => {
      const open = listTags[block.type];
      if (!open) return blockHtml(block);
      const close = `</${open.slice(1, 3)}>`;
      const starts = content[i - 1]?.type !== block.type;
      const ends = content[i + 1]?.type !== block.type;
      return `${starts ? open : ""}${blockHtml(block)}${ends ? close : ""}`;
    })
    .join("");
}
