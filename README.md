# Mail

A calm, keyboard-first mail client for Linux, Windows and macOS, with iOS and Android to follow. Built with [Tauri 2](https://tauri.app) and React.

![Mail inbox with a thread open](docs/screenshot.png)

> **Status:** early. Gmail works on desktop. IMAP/SMTP and mobile builds are next.

## Features

- Smart views (Team, Calendar, Travel, Receipts, Newsletters), mailboxes and colored labels
- Inbox grouped by date, with hover actions and unread counts
- Threads open beside the list, with collapsed history and inline reply, reply all and forward
- Cc and Bcc on new mail and replies, with Reply-To respected
- Block-based composer: `/` commands plus markdown shortcuts (`-`, `1.`, `[]`, `#`, `>`, ` ``` `)
- Command palette (`⌘K` / `Ctrl+K`) to search mail and people and jump anywhere
- Block senders from the right-click menu, using a Gmail filter that sends their mail to Spam
- Gmail sync with a local cache, so the inbox opens instantly and works offline
- Desktop notifications for new Personal mail while the app is in the background
- Keeps running in the system tray (the menu bar on macOS) when you close the window, with a tray setting to quit on close instead
- HTML email in a sandboxed frame, with remote images blocked until you allow them
- Attachments on received mail, saved to your Downloads folder in one click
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
| `!`           | Report spam               |
| `u`           | Toggle read / unread      |
| `s`           | Star                      |
| `r`           | Reply                     |
| `a`           | Reply all                 |
| `f`           | Forward                   |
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

Without Gmail credentials the app runs on built-in demo data. Build a release bundle with `npm run tauri build`.

On macOS, notifications only work in the built app, not under `tauri dev`. Run the app from a normal folder such as Applications, then allow Mail in System Settings → Notifications.

## Connecting Gmail

Mail talks to Gmail directly from your machine with your own Google OAuth client. Nothing goes through a server.

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and enable the **Gmail API**.
2. Under **Google Auth Platform**, set the audience to **External**, keep it in **Testing** and add your Gmail address as a test user.
3. Under **Data access**, add the scopes `https://mail.google.com/` (reading, sending and hearing about new mail instantly over IMAP) and `https://www.googleapis.com/auth/gmail.settings.basic` (filters for blocking senders and sorting them into categories).
4. Under **Clients**, create a client of type **Desktop app**.
5. Copy `.env.example` to `.env` and fill in the client ID and secret, then restart `npm run tauri dev`.

While the app is in Testing mode, Google asks you to sign in again every 7 days.

How your data is handled:

- Sign-in uses OAuth with PKCE through your browser. Mail never sees your password.
- Tokens are stored in the system keychain (macOS Keychain, Windows Credential Manager or the Secret Service on Linux).
- Mail is cached in a local SQLite database in the app data folder and removed when you sign out.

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
  features/
    mailbox/          State, backend interface, selectors, thread actions and navigation
    gmail/            Gmail backend (talks to the Rust side) and Gmail views
    demo/             In-memory demo backend and data
    onboarding/       Sign-in screen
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
src-tauri/src/
  auth/         OAuth with PKCE, loopback redirect and keychain storage
  gmail/        Gmail API client, message conversion, labels and MIME building
  store.rs      SQLite cache
  sync.rs       Full and incremental (history-based) sync
  commands.rs   Commands the frontend calls
```

Each feature folder owns its components, styles, logic and tests. Logic that can be pure lives in plain `.ts` modules next to the components that use it, so it can be unit tested without a DOM.

The UI only talks to a `MailBackend` (`src/features/mailbox/backend.ts`). Gmail and the demo are two implementations of it, so adding IMAP means adding a backend, not changing the UI.

## Roadmap

- [x] Interface on demo data
- [x] Gmail: OAuth sign-in, sync and local cache
- [x] Safe HTML email rendering
- [x] Cc, Bcc, reply all and forward
- [ ] Rich text (HTML) sending and attachments
- [ ] iOS and Android builds
- [ ] IMAP/SMTP accounts

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GPL-3.0-or-later](LICENSE)
