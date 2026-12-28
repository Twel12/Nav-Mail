import { useCallback, useMemo, useRef, useState } from "react";
import { Toast } from "@/components/Toast";
import { type Hotkeys, useHotkeys } from "@/hooks/useHotkeys";
import { CommandPalette } from "@/features/command-palette/CommandPalette";
import { Composer } from "@/features/composer/Composer";
import { isDraftOnly, lastMessage, threadsInView } from "@/features/mailbox/selectors";
import { stateOf, type ThreadState } from "@/features/mailbox/threads";
import {
  muteAction,
  snoozeAction,
  type ThreadAction,
  threadActions,
} from "@/features/mailbox/threadActions";
import type { Unsent } from "@/features/mailbox/mailboxContext";
import { useMailbox } from "@/features/mailbox/useMailbox";
import { useSelection } from "@/features/mailbox/useSelection";
import { undoSendSeconds } from "@/features/mailbox/undoSend";
import { useThreadNavigation } from "@/features/mailbox/useThreadNavigation";
import { homeViewFor, personView, searchView } from "@/features/mailbox/views";
import { Welcome } from "@/features/onboarding/Welcome";
import { useAppSettings } from "@/features/settings/appSettings";
import { Settings, type SettingsPage } from "@/features/settings/Settings";
import { ShortcutSheet } from "@/features/shortcuts/ShortcutSheet";
import { SnoozeContext } from "@/features/snooze/snoozeContext";
import { CategoryContext } from "@/features/categories/categoryContext";
import { CategoryPicker } from "@/features/categories/CategoryPicker";
import { LaterPicker } from "@/features/later/LaterPicker";
import { Sidebar } from "@/features/sidebar/Sidebar";
import { useSearch } from "@/features/search/useSearch";
import { useTheme } from "@/features/theme/useTheme";
import { ThreadList } from "@/features/thread-list/ThreadList";
import { ThreadView } from "@/features/thread-view/ThreadView";
import { cx } from "@/lib/cx";
import { parseAddresses } from "@/lib/addresses";
import { parseMailto } from "@/lib/mailto";
import { printPage } from "@/lib/printPage";
import { formatLaterTime } from "@/lib/format";
import type { ResumableDraft, Thread, View } from "@/types/mail";

import { useAppMenu } from "./useAppMenu";
import { useLayout } from "./useLayout";
import { useMailtoLinks } from "./useMailtoLinks";

const noop = () => {};

interface Resumed {
  key: number;
  threadId: string;
  draft: ResumableDraft;
}

interface Undo {
  key: number;
  message: string;
  states: ThreadState[];
  revert?: () => void;
  undoable: boolean;
}
import "./App.css";

export function App() {
  const mailbox = useMailbox();
  const { theme, choice, setChoice, toggleTheme } = useTheme();
  useAppSettings();
  const { layout, setLayout, toggleLayout } = useLayout();
  const [view, setView] = useState<View>(mailbox.views[0]);
  const [beforeSearch, setBeforeSearch] = useState(view);
  const results = useSearch(view.search ?? "");
  const [composing, setComposing] = useState<{
    saved?: ResumableDraft;
    from?: string;
    key: number;
  } | null>(null);
  const composerCount = useRef(0);
  const openComposer = (saved?: ResumableDraft, from?: string) =>
    setComposing({ saved, from, key: ++composerCount.current });
  const [resumed, setResumed] = useState<Resumed | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settings, setSettings] = useState<SettingsPage | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [snoozing, setSnoozing] = useState<Thread[] | null>(null);
  const [categorizing, setCategorizing] = useState<Thread | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [readHere, setReadHere] = useState<string[]>([]);
  const dismissUndo = useCallback(() => setUndo(null), []);

  const inView = useMemo(
    () => threadsInView(mailbox.threads, view.search ? searchView(view.search, results.ids) : view),
    [mailbox.threads, view, results.ids],
  );
  const threads = useMemo(
    () =>
      unreadOnly
        ? inView.filter((thread) => thread.unread || readHere.includes(thread.id))
        : inView,
    [inView, unreadOnly, readHere],
  );
  const nav = useThreadNavigation(threads, mailbox.threads, (id) => {
    if (unreadOnly) setReadHere((ids) => [...ids, id]);
    if (mailbox.threads.find((thread) => thread.id === id)?.unread) mailbox.setUnread([id], false);
  });
  const selection = useSelection(threads);
  if (resumed && nav.openId !== resumed.threadId) setResumed(null);

  const toggleUnreadOnly = () => {
    setUnreadOnly(!unreadOnly);
    setReadHere([]);
    selection.clear();
  };

  const selectView = (next: View) => {
    setReadHere([]);
    setView(next);
    nav.close();
    selection.clear();
    setSidebarOpen(false);
  };

  const searchFor = (query: string) => {
    if (!view.search) setBeforeSearch(view);
    setUnreadOnly(false);
    selectView(searchView(query));
  };

  const closeSearch = () => selectView(beforeSearch);

  const runAction = (targets: Thread[], action: ThreadAction) => {
    const states = targets.map(stateOf);
    nav.runAction(targets, action);
    if (action.removes) selection.clear();
    if (action.done) {
      setUndo({
        key: Date.now(),
        message: action.done(targets.length),
        states,
        revert: action.undo,
        undoable: action.removes || action.undo !== undefined,
      });
    }
  };

  const undoLast = () => {
    if (mailbox.unsent) return undoSend();
    if (mailbox.scheduledNotice) return undoSchedule();
    if (!undo?.undoable) return;
    undo.revert?.();
    mailbox.restore(undo.states);
    setUndo(null);
  };

  const resumeDraft = (thread: Thread) => {
    if (thread.folder === "scheduled") {
      return mailbox.editScheduled(thread.id).then((message) => message && resume(message));
    }
    return mailbox
      .openDraft(lastMessage(thread).id)
      .then((saved) => saved && openComposer(saved, thread.account));
  };

  const open = (id: string) => {
    const thread = threads.find((t) => t.id === id)!;
    if (isDraftOnly(thread)) resumeDraft(thread);
    else nav.open(id);
  };

  const show = (thread: Thread) => {
    if (!view.matches(thread)) setView(homeViewFor(thread, mailbox));
    nav.open(thread.id);
  };

  const openFromPalette = (thread: Thread) => {
    if (isDraftOnly(thread)) return resumeDraft(thread);
    show(thread);
  };

  const resume = async (message: Unsent) => {
    const { from, draft, threadId } = message;
    const id = (await mailbox.saveDraft(from, draft, threadId, message.draftId)) ?? message.draftId;
    const saved: ResumableDraft = {
      id,
      to: parseAddresses(draft.to),
      cc: parseAddresses(draft.cc),
      bcc: parseAddresses(draft.bcc),
      subject: draft.subject,
      text: draft.body,
      attachments: draft.attachments,
      options: message.options,
    };
    const thread = threadId && mailbox.threads.find((t) => t.id === threadId);
    if (!thread) return openComposer(saved, from);
    setResumed({ key: message.key, threadId: thread.id, draft: saved });
    show(thread);
  };

  const undoSend = () => {
    const message = mailbox.undoSend();
    if (message) resume(message);
  };

  const openNotSent = () => {
    const message = mailbox.notSent;
    if (!message) return;
    mailbox.dismissNotSent();
    resume(message);
  };

  const undoSchedule = () => {
    const notice = mailbox.scheduledNotice;
    if (!notice) return;
    mailbox.dismissScheduled();
    mailbox.editScheduled(notice.id).then((message) => message && resume(message));
  };

  const compose = () => openComposer();
  const search = () => setPaletteOpen(true);
  const openSettings = () => setSettings({ tab: "general" });
  const addAccount = () => setSettings({ tab: "accounts", adding: true });
  const shortcutsEnabled =
    !composing && !paletteOpen && !settings && !shortcutsOpen && !snoozing && !categorizing;

  const snoozeUntil = (until: number) => {
    runAction(snoozing!, snoozeAction(snoozing!, until, mailbox.snooze));
    setSnoozing(null);
  };

  useAppMenu({ settings: openSettings, compose, sync: mailbox.sync, search });
  useMailtoLinks((url) => openComposer(parseMailto(url)));

  useHotkeys(
    {
      "mod+k": () => setPaletteOpen((open) => !open),
      "mod+,": openSettings,
    },
    true,
  );

  const hotkeys: Hotkeys = {
    j: () => nav.step(1),
    k: () => nav.step(-1),
    ArrowDown: () => nav.step(1),
    ArrowUp: () => nav.step(-1),
    Enter: () => nav.current && open(nav.current.id),
    o: () => nav.current && open(nav.current.id),
    Escape: () => {
      if (selection.checked.length) selection.clear();
      else if (view.search && !nav.openThread) closeSearch();
      else nav.close();
    },
    x: () => nav.current && selection.toggle(nav.current.id),
    "mod+a": selection.selectAll,
    z: undoLast,
    "mod+z": undoLast,
    c: compose,
    "/": search,
    U: toggleUnreadOnly,
    "?": () => setShortcutsOpen(true),
  };
  if (nav.openThread) hotkeys["mod+p"] = printPage;
  const targets = selection.checked.length ? selection.checked : nav.current ? [nav.current] : [];
  if (targets.length) {
    const mute = muteAction(targets, mailbox.mute);
    for (const action of [
      ...threadActions(targets, { ...mailbox, pickSnooze: setSnoozing }),
      ...(mute ? [mute] : []),
    ]) {
      if (action.hotkey) hotkeys[action.hotkey] = () => runAction(targets, action);
    }
  }
  useHotkeys(hotkeys, shortcutsEnabled);

  return (
    <SnoozeContext.Provider value={setSnoozing}>
      <CategoryContext.Provider value={setCategorizing}>
        <div
          className={cx("app", `app--${layout}`, nav.openThread && "has-thread")}
          data-tauri-drag-region
        >
          <Sidebar
            activeView={view}
            open={sidebarOpen}
            onSelectView={selectView}
            onCompose={compose}
            onSearch={search}
            onOpenSettings={openSettings}
            onOpenAccount={(account) => setSettings({ tab: "accounts", account })}
            onClose={() => setSidebarOpen(false)}
          />
          <main className="app__main">
            <ThreadList
              key={view.id}
              view={view}
              threads={threads}
              selectedId={nav.selectedId}
              openId={nav.openId}
              selection={selection}
              onOpen={open}
              onAction={runAction}
              onMenu={() => setSidebarOpen(true)}
              onCompose={compose}
              layout={layout}
              onToggleLayout={toggleLayout}
              unreadOnly={unreadOnly}
              onToggleUnreadOnly={toggleUnreadOnly}
              search={results}
              onEditSearch={search}
              onCloseSearch={closeSearch}
            />
            {!nav.openThread && layout === "split" && (
              <div className="app__empty-pane" data-tauri-drag-region>
                <Welcome onAddAccount={addAccount} />
              </div>
            )}
            {nav.openThread && (
              <ThreadView
                key={`${nav.openThread.id}:${resumed?.key ?? ""}`}
                resume={resumed?.threadId === nav.openThread.id ? resumed.draft : undefined}
                thread={nav.openThread}
                onClose={nav.close}
                onStep={nav.step}
                onAction={runAction}
                hotkeysEnabled={shortcutsEnabled}
                theme={theme}
              />
            )}
          </main>

          {mailbox.unsent ? (
            <Toast
              key={mailbox.unsent.key}
              message="Sending…"
              action="Undo"
              hotkey="Z"
              duration={undoSendSeconds() * 1000}
              onAction={undoSend}
              onDismiss={noop}
            />
          ) : mailbox.notSent ? (
            <Toast
              key={mailbox.notSent.key}
              message="Couldn't send your message."
              action="Open"
              onAction={openNotSent}
              onDismiss={mailbox.dismissNotSent}
            />
          ) : mailbox.scheduledNotice ? (
            <Toast
              key={mailbox.scheduledNotice.key}
              message={
                mailbox.scheduledNotice.offline
                  ? "You're offline. It will send when you're back online."
                  : `Scheduled for ${formatLaterTime(mailbox.scheduledNotice.sendAt)}`
              }
              action="Undo"
              hotkey="Z"
              onAction={undoSchedule}
              onDismiss={mailbox.dismissScheduled}
            />
          ) : (
            undo && (
              <Toast
                key={undo.key}
                message={undo.message}
                action={undo.undoable ? "Undo" : undefined}
                hotkey="Z"
                onAction={undoLast}
                onDismiss={dismissUndo}
              />
            )
          )}
          {composing && (
            <Composer
              key={composing.key}
              saved={composing.saved}
              from={composing.from}
              onClose={() => setComposing(null)}
            />
          )}
          {settings && (
            <Settings
              page={settings}
              themeChoice={choice}
              layout={layout}
              onThemeChoice={setChoice}
              onLayout={setLayout}
              onClose={() => setSettings(null)}
            />
          )}
          {paletteOpen && (
            <CommandPalette
              initialQuery={view.search ?? ""}
              onSearch={searchFor}
              onClose={() => setPaletteOpen(false)}
              onCompose={compose}
              onToggleTheme={toggleTheme}
              onOpenSettings={openSettings}
              onAddAccount={mailbox.setup && addAccount}
              onShowShortcuts={() => setShortcutsOpen(true)}
              unreadOnly={unreadOnly}
              onToggleUnreadOnly={toggleUnreadOnly}
              onSelectView={selectView}
              onSelectPerson={(person) => selectView(personView(person))}
              onOpenThread={openFromPalette}
            />
          )}
          {shortcutsOpen && <ShortcutSheet onClose={() => setShortcutsOpen(false)} />}
          {categorizing && (
            <CategoryPicker thread={categorizing} onClose={() => setCategorizing(null)} />
          )}
          {snoozing && (
            <LaterPicker
              title="Snooze until…"
              action="Snooze"
              onPick={snoozeUntil}
              onClose={() => setSnoozing(null)}
            />
          )}
        </div>
      </CategoryContext.Provider>
    </SnoozeContext.Provider>
  );
}
