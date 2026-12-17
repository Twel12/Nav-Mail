import { Moon, SquarePen } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { lastMessage } from "@/features/mailbox/selectors";
import { smartViews, folderViews, labelView } from "@/features/mailbox/views";
import type { Label, Thread, View } from "@/types/mail";

export interface PaletteItem {
  key: string;
  section: string;
  icon: ReactNode;
  title: string;
  detail?: string;
  shortcut?: string;
  run: () => void;
}

export interface PaletteHandlers {
  onCompose: () => void;
  onToggleTheme: () => void;
  onSelectView: (view: View) => void;
  onOpenThread: (thread: Thread) => void;
}

function matchesThread(thread: Thread, query: string) {
  return (
    thread.subject.toLowerCase().includes(query) ||
    thread.messages.some(
      (m) => m.from.name.toLowerCase().includes(query) || m.body.toLowerCase().includes(query),
    )
  );
}

export function paletteItems(
  query: string,
  threads: Thread[],
  labels: Label[],
  handlers: PaletteHandlers,
): PaletteItem[] {
  const q = query.trim().toLowerCase();

  const actions: PaletteItem[] = [
    {
      key: "compose",
      section: "Actions",
      icon: <SquarePen size={16} />,
      title: "New message",
      shortcut: "C",
      run: handlers.onCompose,
    },
    {
      key: "theme",
      section: "Actions",
      icon: <Moon size={16} />,
      title: "Toggle dark mode",
      run: handlers.onToggleTheme,
    },
    ...[...smartViews, ...folderViews, ...labels.map(labelView)].map((view) => ({
      key: view.id,
      section: "Go to",
      icon: view.icon,
      title: view.name,
      run: () => handlers.onSelectView(view),
    })),
  ];

  const emails = threads
    .filter((thread) => thread.folder !== "trash" && (!q || matchesThread(thread, q)))
    .slice(0, q ? 8 : 5)
    .map((thread) => ({
      key: thread.id,
      section: q ? "Emails" : "Recent",
      icon: <Avatar person={lastMessage(thread).from} size={20} />,
      title: thread.subject,
      detail: lastMessage(thread).from.name,
      run: () => handlers.onOpenThread(thread),
    }));

  return [...actions.filter((item) => !q || item.title.toLowerCase().includes(q)), ...emails];
}
