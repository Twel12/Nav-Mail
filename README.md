# Mail

A calm, keyboard-first mail client for Linux, Windows and macOS, with iOS and Android to follow. Built with [Tauri 2](https://tauri.app) and React.

![Mail inbox with a thread open](docs/screenshot.png)

> **Status:** early. The interface runs on demo data. Gmail support is next, then IMAP/SMTP.

## Features

- Smart views (Team, Calendar, Travel, Receipts, Newsletters), mailboxes and colored labels
- Inbox grouped by date, with hover actions and unread counts
- Threads open beside the list, with collapsed history and inline replies
- Block-based composer: `/` commands plus markdown shortcuts (`-`, `1.`, `[]`, `#`, `>`, ` ``` `)
- Command palette (`⌘K` / `Ctrl+K`) to search mail and jump anywhere
- Light and dark themes that follow the system
- Responsive layout that becomes a single-pane app on phones

## Keyboard shortcuts

| Key           | Action                    |
| ------------- | ------------------------- |
| `j` / `k`     | Next / previous thread    |
| `Enter` / `o` | Open thread               |
| `Esc`         | Close thread              |
| `e`           | Archive                   |
| `#`           | Delete                    |
| `u`           | Toggle read / unread      |
| `s`           | Star                      |
| `c`           | New message               |
| `/` or `⌘K`   | Command palette           |
| `⌘Enter`      | Send (composer and reply) |

## Getting started

Prerequisites: Node.js 24+, Rust (stable) and the [Tauri system dependencies](https://tauri.app/start/prerequisites/) for your OS.

```sh
npm install
npm run tauri dev   # desktop app
npm run dev         # browser only, at http://localhost:1420
```

Build a release bundle with `npm run tauri build`.

## Scripts

| Script                 | What it does                      |
| ---------------------- | --------------------------------- |
| `npm run typecheck`    | TypeScript type check             |
| `npm run lint`         | ESLint                            |
| `npm run format`       | Format with Prettier              |
| `npm run format:check` | Check formatting                  |
| `npm test`             | Unit tests with Vitest            |
| `npm run build`        | Type check and build the frontend |

## Project structure

```
src/
  app/          App shell: layout, view state and keyboard shortcuts
  components/   Shared UI primitives (Button, IconButton, Modal, Avatar, LabelTag)
  data/         Demo mailbox used until real accounts are connected
  features/
    mailbox/          State, selectors, thread actions and navigation
    sidebar/          Account, views, mailboxes and labels
    thread-list/      Date-grouped inbox list
    thread-view/      Reader, messages and reply box
    editor/           Block editor with slash commands
    composer/         New message dialog
    command-palette/  ⌘K search and commands
    theme/            Light and dark mode
  hooks/        Generic React hooks
  lib/          Framework-free helpers
  styles/       Design tokens, label colors and base styles
  test/         Shared test fixtures
src-tauri/      Rust shell for desktop and mobile
```

Each feature folder owns its components, styles, logic and tests. Logic that can be pure lives in plain `.ts` modules next to the components that use it, so it can be unit tested without a DOM.

## Roadmap

- [x] Interface on demo data
- [ ] Gmail: OAuth sign-in, sync and local cache
- [ ] Safe HTML email rendering
- [ ] iOS and Android builds
- [ ] IMAP/SMTP accounts

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GPL-3.0-or-later](LICENSE)
