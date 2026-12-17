import {
  Code,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  ListTodo,
  type LucideIcon,
  Minus,
  TextQuote,
  Type,
} from "lucide-react";
import type { BlockType } from "./blocks";

export interface BlockCommand {
  type: BlockType;
  name: string;
  hint: string;
  icon: LucideIcon;
}

export const blockCommands: BlockCommand[] = [
  { type: "text", name: "Text", hint: "Plain paragraph", icon: Type },
  { type: "h1", name: "Heading 1", hint: "Big section heading", icon: Heading1 },
  { type: "h2", name: "Heading 2", hint: "Medium section heading", icon: Heading2 },
  { type: "bullet", name: "Bulleted list", hint: "Simple bulleted list", icon: List },
  { type: "numbered", name: "Numbered list", hint: "List with numbering", icon: ListOrdered },
  { type: "todo", name: "To-do list", hint: "Track tasks with checkboxes", icon: ListTodo },
  { type: "quote", name: "Quote", hint: "Capture a quote", icon: TextQuote },
  { type: "code", name: "Code", hint: "Code snippet", icon: Code },
  { type: "divider", name: "Divider", hint: "Separate sections", icon: Minus },
];

export function filterCommands(query: string) {
  const q = query.toLowerCase();
  return blockCommands.filter((command) => command.name.toLowerCase().includes(q));
}

export const blockPlaceholders: Partial<Record<BlockType, string>> = {
  text: "Press '/' for commands",
  h1: "Heading 1",
  h2: "Heading 2",
  bullet: "List",
  numbered: "List",
  todo: "To-do",
  quote: "Empty quote",
  code: "Code",
};
