import { Keyboard, ListFilter, Moon, RefreshCw, Settings, SquarePen, UserPlus } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { lastMessage, matchesPerson } from "@/features/mailbox/selectors";
import type { Person, Thread, View } from "@/types/mail";
import { keyLabel } from "@/lib/keys";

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
  onOpenSettings: () => void;
  onShowShortcuts: () => void;
  unreadOnly: boolean;
  onToggleUnreadOnly: () => void;
  onSync: () => void;
  onAddAccount?: () => void;
  onSelectView: (view: View) => void;
  onSelectPerson: (person: Person) => void;
  onOpenThread: (thread: Thread) => void;
}

function matchesThread(thread: Thread, query: string) {
  return (
    thread.subject.toLowerCase().includes(query) ||
    thread.messages.some(
      (m) => m.from.name.toLowerCase().includes(query) || m.snippet.toLowerCase().includes(query),
    )
  );
}

export function paletteItems(
  query: string,
  threads: Thread[],
  found: string[],
  views: View[],
  people: Person[],
  handlers: PaletteHandlers,
): PaletteItem[] {
  const q = query.trim().toLowerCase();
  const action = (
    key: string,
    title: string,
    icon: ReactNode,
    run: () => void,
    shortcut?: string,
  ) => ({
    key,
    section: "Actions",
    icon,
    title,
    shortcut,
    run,
  });

  const actions: PaletteItem[] = [
    action("compose", "New message", <SquarePen size={16} />, handlers.onCompose, "C"),
    action(
      "unread",
      handlers.unreadOnly ? "Show all mail" : "Show unread only",
      <ListFilter size={16} />,
      handlers.onToggleUnreadOnly,
      keyLabel("shift+u"),
    ),
    action("sync", "Sync now", <RefreshCw size={16} />, handlers.onSync),
    action("theme", "Toggle dark mode", <Moon size={16} />, handlers.onToggleTheme),
    action(
      "settings",
      "Settings",
      <Settings size={16} />,
      handlers.onOpenSettings,
      keyLabel("mod+,"),
    ),
    action(
      "shortcuts",
      "Keyboard shortcuts",
      <Keyboard size={16} />,
      handlers.onShowShortcuts,
      "?",
    ),
    ...(handlers.onAddAccount
      ? [action("addAccount", "Add account", <UserPlus size={16} />, handlers.onAddAccount)]
      : []),
    ...views.map((view) => ({
      key: view.id,
      section: "Go to",
      icon: view.icon,
      title: view.name,
      run: () => handlers.onSelectView(view),
    })),
  ];

  const matchingPeople = (q ? people.filter((person) => matchesPerson(person, q)) : [])
    .slice(0, 5)
    .map((person) => ({
      key: person.email,
      section: "People",
      icon: <Avatar person={person} size={20} />,
      title: person.name || person.email,
      detail: person.name && person.name !== person.email ? person.email : undefined,
      run: () => handlers.onSelectPerson(person),
    }));

  const emails = threads
    .filter(
      (thread) =>
        thread.folder !== "trash" && (!q || matchesThread(thread, q) || found.includes(thread.id)),
    )
    .slice(0, q ? 8 : 5)
    .map((thread) => ({
      key: thread.id,
      section: q ? "Emails" : "Recent",
      icon: <Avatar person={lastMessage(thread).from} size={20} />,
      title: thread.subject,
      detail: lastMessage(thread).from.name,
      run: () => handlers.onOpenThread(thread),
    }));

  return [
    ...actions.filter((item) => !q || item.title.toLowerCase().includes(q)),
    ...matchingPeople,
    ...emails,
  ];
}
