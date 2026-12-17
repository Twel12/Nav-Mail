import { useState } from "react";
import { type Hotkeys, useHotkeys } from "@/hooks/useHotkeys";
import { CommandPalette } from "@/features/command-palette/CommandPalette";
import { Composer } from "@/features/composer/Composer";
import { threadsInView } from "@/features/mailbox/selectors";
import { threadActions } from "@/features/mailbox/threadActions";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { useThreadNavigation } from "@/features/mailbox/useThreadNavigation";
import { homeViewFor, personView } from "@/features/mailbox/views";
import { Sidebar } from "@/features/sidebar/Sidebar";
import { useTheme } from "@/features/theme/useTheme";
import { ThreadList } from "@/features/thread-list/ThreadList";
import { ThreadView } from "@/features/thread-view/ThreadView";
import { cx } from "@/lib/cx";
import type { Thread, View } from "@/types/mail";
import "./App.css";

export function App() {
  const mailbox = useMailbox();
  const { theme, toggleTheme } = useTheme();
  const [view, setView] = useState<View>(mailbox.views[0]);
  const [composing, setComposing] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const threads = threadsInView(mailbox.threads, view);
  const nav = useThreadNavigation(threads, (id) => mailbox.setUnread(id, false));

  const selectView = (next: View) => {
    setView(next);
    nav.close();
    setSidebarOpen(false);
  };

  const openFromPalette = (thread: Thread) => {
    if (!view.matches(thread)) setView(homeViewFor(thread, mailbox));
    nav.open(thread.id);
  };

  const compose = () => setComposing(true);
  const search = () => setPaletteOpen(true);

  const hotkeys: Hotkeys = {
    "mod+k": () => setPaletteOpen((open) => !open),
    j: () => nav.step(1),
    k: () => nav.step(-1),
    ArrowDown: () => nav.step(1),
    ArrowUp: () => nav.step(-1),
    Enter: () => nav.current && nav.open(nav.current.id),
    o: () => nav.current && nav.open(nav.current.id),
    Escape: nav.close,
    c: compose,
    "/": search,
  };
  if (nav.current) {
    const thread = nav.current;
    for (const action of threadActions(thread, mailbox)) {
      if (action.hotkey) hotkeys[action.hotkey] = () => nav.runAction(thread, action);
    }
  }
  useHotkeys(hotkeys, !composing && !paletteOpen);

  return (
    <div className={cx("app", nav.openThread && "has-thread")}>
      <Sidebar
        activeView={view}
        open={sidebarOpen}
        theme={theme}
        onSelectView={selectView}
        onCompose={compose}
        onSearch={search}
        onToggleTheme={toggleTheme}
        onClose={() => setSidebarOpen(false)}
      />
      <main className="app__main">
        <ThreadList
          view={view}
          threads={threads}
          selectedId={nav.selectedId}
          openId={nav.openId}
          onOpen={nav.open}
          onAction={nav.runAction}
          onMenu={() => setSidebarOpen(true)}
          onCompose={compose}
        />
        {nav.openThread && (
          <ThreadView
            key={nav.openThread.id}
            thread={nav.openThread}
            onClose={nav.close}
            onStep={nav.step}
            onAction={nav.runAction}
            hotkeysEnabled={!composing && !paletteOpen}
            theme={theme}
          />
        )}
      </main>

      {composing && <Composer onClose={() => setComposing(false)} />}
      {paletteOpen && (
        <CommandPalette
          onClose={() => setPaletteOpen(false)}
          onCompose={compose}
          onToggleTheme={toggleTheme}
          onSelectView={selectView}
          onSelectPerson={(person) => selectView(personView(person))}
          onOpenThread={openFromPalette}
        />
      )}
    </div>
  );
}
