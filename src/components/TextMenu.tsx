import { AtSign, Copy, ExternalLink, Link, Scissors, TextSelect } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { isExternalLink } from "@/lib/emailHtml";
import { openExternal } from "@/lib/openExternal";
import { ContextMenu, type MenuItem } from "./ContextMenu";

type Field = HTMLInputElement | HTMLTextAreaElement;

interface Menu {
  x: number;
  y: number;
  sections: MenuItem[][];
}

const fieldSelector = "input:not([type=checkbox]):not([type=file]), textarea";

function fieldSections(field: Field): MenuItem[][] {
  const start = field.selectionStart ?? 0;
  const end = field.selectionEnd ?? 0;
  const run = (command: "cut" | "copy") => () => {
    field.focus();
    field.setSelectionRange(start, end);
    document.execCommand(command);
  };
  const cut: MenuItem = { id: "cut", label: "Cut", icon: Scissors, hotkey: "⌘X", run: run("cut") };
  const copy: MenuItem = { id: "copy", label: "Copy", icon: Copy, hotkey: "⌘C", run: run("copy") };
  const selectAll: MenuItem = {
    id: "selectAll",
    label: "Select all",
    icon: TextSelect,
    hotkey: "⌘A",
    run: () => {
      field.focus();
      field.select();
    },
  };
  const editing = start !== end ? (field.readOnly ? [copy] : [cut, copy]) : [];
  return [editing, [selectAll]];
}

function selectionItems(doc: Document): MenuItem[] {
  const text = doc.getSelection()?.toString() ?? "";
  if (!text) return [];
  const copy = () => navigator.clipboard.writeText(text);
  return [{ id: "copy", label: "Copy", icon: Copy, hotkey: "⌘C", run: copy }];
}

function linkItems(source: Element | null): MenuItem[] {
  const link = source?.closest<HTMLAnchorElement>("a[href]");
  if (!link || !isExternalLink(link.href)) return [];
  const mail = link.protocol === "mailto:";
  const text = mail ? decodeURIComponent(link.pathname) : link.href;
  const copy = () => navigator.clipboard.writeText(text);
  const copyItem: MenuItem = {
    id: "copyLink",
    label: mail ? "Copy email address" : "Copy link",
    icon: mail ? AtSign : Link,
    run: copy,
  };
  if (mail) return [copyItem];
  const open = () => openExternal(link.href);
  return [{ id: "openLink", label: "Open link", icon: ExternalLink, run: open }, copyItem];
}

function pageSections(event: MouseEvent): MenuItem[][] {
  const target = event.target as Element;
  if (!(target instanceof HTMLIFrameElement)) return [selectionItems(document), linkItems(target)];
  const doc = target.contentDocument!;
  const rect = target.getBoundingClientRect();
  const source = doc.elementFromPoint(event.clientX - rect.left, event.clientY - rect.top);
  return [selectionItems(doc), linkItems(source)];
}

export function TextMenu() {
  const [menu, setMenu] = useState<Menu | null>(null);
  const close = useCallback(() => setMenu(null), []);

  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      const target = event.target as Element;
      const field = target.closest<Field>(fieldSelector);
      const sections = (field ? fieldSections(field) : pageSections(event)).filter(
        (section) => section.length,
      );
      if (sections.length) setMenu({ x: event.clientX, y: event.clientY, sections });
    };
    document.addEventListener("contextmenu", onContextMenu);
    return () => document.removeEventListener("contextmenu", onContextMenu);
  }, []);

  return menu && <ContextMenu x={menu.x} y={menu.y} sections={menu.sections} onClose={close} />;
}
