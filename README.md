<div align="center">

<img src="src/assets/app-icons/classic.svg" alt="" width="112" />

# Nav Mail

**Mail that minds its own business.**

A calm, keyboard-first, open source mail app for macOS, Windows and Linux.<br />
It talks straight to your mail provider, with no server of ours in between.

[navmail.app](https://navmail.app) · [Features](#features) · [Getting started](#getting-started) · [Contributing](CONTRIBUTING.md)

</div>

![Nav Mail inbox with a thread open](docs/screenshot.png)

> **Status:** early. Gmail and IMAP/SMTP accounts work on macOS, Windows and Linux. There are no downloads yet, so for now you [build it yourself](#getting-started). Mobile builds are next. Built with [Tauri 2](https://tauri.app), Rust and React.

## Features

**Accounts**

- Gmail (OAuth) and any IMAP/SMTP account, with server settings filled in for iCloud, Yahoo, AOL and others
- Several accounts at once, with a combined "All accounts" inbox
- Mail is cached locally, so the inbox opens instantly and works offline
- Archive, star, delete and mark mail while offline; changes are saved and sent when you're back
- New mail arrives over IMAP IDLE, plus a background sync every minute

**Reading**

- Smart views (Team, Calendar, Travel, Receipts, Newsletters), mailboxes and colored labels
- Custom IMAP folders show up as labels
- Inbox grouped by date, with hover actions, unread counts and an unread-only filter
- Threads open beside the list or full width, with collapsed history
- HTML email in a sandboxed frame, with remote images blocked until you allow them
- Preview PDF and image attachments without leaving the app, or save them to Downloads
- Print a conversation or save it as PDF
- Calendar invites show as a card you can answer with Yes, Maybe or No

**Organizing**

- Archive, delete, star, mark read and report spam, on one thread or a selection, with undo
- Snooze until later, and mute threads so new replies stay out of the inbox
- Move a sender's mail into a category
- Block senders, and unsubscribe from mailing lists in one click

**Writing**

- Block-based composer: `/` commands plus markdown shortcuts (`-`, `1.`, `[]`, `#`, `>`, ` ``` `)
- Reply, reply all and forward inline, with Cc, Bcc and Reply-To
- Attach files by picking, dropping or pasting them
- Signatures per account, undo send and scheduled send
- Get reminded when nobody replies, and hold a scheduled reply if they write first
- Mail sent while offline is queued and goes out when you're back online

**Desktop**

- Command palette (`⌘K` / `Ctrl+K`) to search mail and people and jump anywhere, with cached mail found as you type and a results page for everything your provider finds
- Notifications for new mail (only the Personal category on Gmail), with a choice of sounds
- Unread count on the Dock icon on macOS
- Keeps running in the tray (the menu bar on macOS) when the window is closed
- Nine app icons to choose from on macOS and Windows
- Remembers the window size and position
- Light and dark themes that follow the system, and a single-pane layout on narrow windows

## Keyboard shortcuts

Press `?` in the app to see them all.

| Key           | Action                       |
| ------------- | ---------------------------- |
| `j` / `k`     | Next / previous conversation |
| `Enter` / `o` | Open                         |
| `Esc`         | Close or clear selection     |
| `/` or `⌘K`   | Search and command palette   |
| `⇧U`          | Show unread only             |
| `e`           | Archive                      |
| `h`           | Snooze                       |
| `m`           | Mute                         |
| `s`           | Star                         |
| `u`           | Mark read or unread          |
| `!`           | Report spam                  |
| `#`           | Delete                       |
| `x` / `⌘A`    | Select / select all          |
| `z`           | Undo                         |
| `c`           | New message                  |
| `r`           | Reply                        |
| `a`           | Reply all                    |
| `f`           | Forward                      |
| `⌘Enter`      | Send                         |
| `⌘P`          | Print or save as PDF         |
| `⌘,`          | Settings                     |

## Getting started

Prerequisites: Node.js 24+, Rust (stable) and the [Tauri system dependencies](https://tauri.app/start/prerequisites/) for your OS.

```sh
npm install
npm run tauri dev   # desktop app
npm run dev         # browser only, at http://localhost:1420
```

Without Gmail credentials the app still works with IMAP accounts, and the browser build runs on built-in demo data. Build a release bundle for your own OS with `npm run tauri build`.

The **Release** workflow in GitHub Actions makes a macOS universal DMG, a Windows installer and, for Linux, an AppImage, a `.deb`, an `.rpm` and an Arch package in one go, then publishes them as a GitHub release tagged with the app version. Bump the version, then run it from the Actions tab; it needs the `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` repository secrets. The builds are unsigned and contain the OAuth client from those secrets.

On Linux, prefer the package for your distribution over the AppImage: it uses the system's WebKit, which keeps up with newer fonts and graphics drivers. On Arch and its derivatives such as CachyOS, install the Arch package with `sudo pacman -U nav-mail-*.pkg.tar.zst`.

On macOS, notifications only work in the built app, not under `tauri dev`. Run the app from a normal folder such as Applications, then allow Nav Mail in System Settings → Notifications.

## Connecting IMAP accounts

Enter your address on the welcome screen, or under Settings → Accounts → **Add account**. Nav Mail knows the servers of common providers and walks you through making an app password where one is needed, as for iCloud and Yahoo. Outlook and Microsoft 365 aren't supported yet.

For any other domain it looks the servers up. That sends the part of your address after the @, and nothing else, to Cloudflare's DNS service and [Thunderbird's list of mail servers](https://autoconfig.thunderbird.net), and asks the domain itself. If nothing turns up, you can type the servers in.

## Connecting Gmail

Nav Mail talks to Gmail directly from your machine with your own Google OAuth client. Nothing goes through a server.

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and enable the **Gmail API**.
2. Under **Google Auth Platform**, set the audience to **External**, keep it in **Testing** and add your Gmail address as a test user.
3. Under **Data access**, add the scopes `https://mail.google.com/` (reading, sending and hearing about new mail instantly over IMAP) and `https://www.googleapis.com/auth/gmail.settings.basic` (filters for blocking senders and sorting them into categories).
4. Under **Clients**, create a client of type **Desktop app**.
5. Copy `.env.example` to `.env` and fill in the client ID and secret, then restart `npm run tauri dev`.

While the app is in Testing mode, Google asks you to sign in again every 7 days. To avoid that, or to skip the Google Cloud setup, add the account with a [Google app password](https://myaccount.google.com/apppasswords) instead: enter your Gmail address and choose **Use an app password instead**. It needs 2-Step Verification. Categories, filters and Gmail signatures only work with Google sign-in, and archived mail goes to an **Archive** label.

How your data is handled:

- Sign-in uses OAuth with PKCE through your browser. Nav Mail never sees your password.
- Tokens and IMAP passwords are stored in the system keychain (macOS Keychain, Windows Credential Manager or the Secret Service on Linux).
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
    accounts/         Desktop backend (talks to the Rust side), IMAP sign-in and providers
    gmail/            Gmail views
    demo/             In-memory demo backend and data
    onboarding/       Sign-in screen
    sidebar/          Account, views, mailboxes and labels
    thread-list/      Date-grouped inbox list
    thread-view/      Reader, messages and reply box
    editor/           Block editor with slash commands
    composer/         New message dialog
    command-palette/  ⌘K search and commands
    search/           Search results bar, progress and status
    settings/         Accounts, signatures, blocked senders and preferences
    snooze/, later/   Snooze and scheduled-send pickers
    categories/       Category picker
    shortcuts/        Keyboard shortcut sheet
    theme/            Light and dark mode
  hooks/        Generic React hooks
  lib/          Framework-free helpers
  styles/       Design tokens, label colors and base styles
  test/         Shared test fixtures
src-tauri/src/
  auth/           OAuth with PKCE, loopback redirect and keychain storage
  gmail/          Gmail API client, message conversion, labels and filters
  imap/           IMAP sync, folders, actions and the GreenMail end-to-end test
  smtp.rs         Sending for IMAP accounts
  remote.rs       Picks Gmail or IMAP for each account
  background.rs   Sync loop, snoozes and scheduled sends
  store.rs        SQLite cache
  discover.rs     Mail server lookup for an address
  changes.rs      Changes waiting to reach the server
  search.rs       Full-text index over cached mail
  reminders.rs    Reminders for mail nobody answered
  commands.rs     Commands the frontend calls
```

Each feature folder owns its components, styles, logic and tests. Logic that can be pure lives in plain `.ts` modules next to the components that use it, so it can be unit tested without a DOM.

The UI only talks to a `MailBackend` (`src/features/mailbox/backend.ts`). The desktop backend and the demo are its two implementations. On the Rust side each account is either Gmail or IMAP behind `remote.rs`, so the UI doesn't care which kind it is.

## Roadmap

- [x] Interface on demo data
- [x] Gmail: OAuth sign-in, sync and local cache
- [x] Safe HTML email rendering
- [x] Cc, Bcc, reply all and forward
- [x] Rich text (HTML) sending and attachments
- [x] IMAP/SMTP accounts
- [x] Snooze, scheduled send, undo send and offline outbox
- [x] macOS, Windows and Linux builds
- [x] Calendar invites
- [ ] Mail rules
- [ ] Auto-update
- [ ] iOS and Android builds

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks and how pull requests work, and [MAINTAINERS.md](MAINTAINERS.md) for who reviews and releases. Report security problems privately as described in [SECURITY.md](SECURITY.md). Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[GPL-3.0-or-later](LICENSE)
