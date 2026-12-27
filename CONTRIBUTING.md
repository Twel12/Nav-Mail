# Contributing

Thanks for helping out. Bug reports, ideas and pull requests are all welcome. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Reporting bugs and asking for features

Open an issue with the **Bug report** or **Feature request** form. For a bug, say which platform and account type (Gmail or IMAP) you were on, and what you expected to happen.

Found a security problem? Don't open an issue. Follow [SECURITY.md](SECURITY.md) instead.

For anything bigger than a small fix, open an issue first so we can agree on the approach before you write the code.

## Setup

You need Node.js 24+, Rust (stable) and the [Tauri system dependencies](https://tauri.app/start/prerequisites/) for your OS.

```sh
npm install
npm run tauri dev   # desktop app
npm run dev         # interface only, on demo data, at http://localhost:1420
```

`npm run dev` is the quickest way to work on UI. Gmail needs your own OAuth client, set up as below; IMAP accounts work without one.

On Linux, prefer the package for your distribution over the AppImage: it uses the system's WebKit, which keeps up with newer fonts and graphics drivers. On Arch and its derivatives such as CachyOS, install the Arch package with `sudo pacman -U nav-mail-*.pkg.tar.zst`.

On macOS, notifications only work in the built app, not under `tauri dev`. Run the app from a normal folder such as Applications, then allow Nav Mail in System Settings → Notifications.

### Connecting Gmail

Nav Mail talks to Gmail directly from your machine with your own Google OAuth client. Nothing goes through a server.

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and enable the **Gmail API**.
2. Under **Google Auth Platform**, set the audience to **External**, keep it in **Testing** and add your Gmail address as a test user.
3. Under **Data access**, add the scopes `https://mail.google.com/` (reading, sending and hearing about new mail instantly over IMAP) and `https://www.googleapis.com/auth/gmail.settings.basic` (filters for blocking senders and sorting them into categories).
4. Under **Clients**, create a client of type **Desktop app**.
5. Copy `.env.example` to `.env` and fill in the client ID and secret, then restart `npm run tauri dev`.

While the app is in Testing mode, Google asks you to sign in again every 7 days. To avoid that, or to skip the Google Cloud setup, add the account with a [Google app password](https://myaccount.google.com/apppasswords) instead: enter your Gmail address and choose **Use an app password instead**. It needs 2-Step Verification. Categories, filters and Gmail signatures only work with Google sign-in, and archived mail goes to an **Archive** label.

## Making a change

1. Fork the repository and create a branch from `main`, named after the change: `feature/mail-rules`, `fix/unread-count`.
2. Keep the pull request focused on one change. Unrelated clean-ups go in their own pull request.
3. Write commit messages as a short, plain sentence saying what changed: `Show invites that arrive only as an .ics file`. Add a second line with the reason if it isn't obvious.
4. Add or update tests for new logic.
5. Bump the version as the last commit (see below).
6. Open the pull request and fill in the template.

## Versions

Every pull request that changes the app bumps the version once, as its last commit, with the message `Bump version to X.Y.Z`. Pick the size of the bump from the change:

- **Patch** (0.7.1 → 0.7.2) for fixes and small tweaks.
- **Minor** (0.7.2 → 0.8.0) for a new feature.
- **Major** (0.8.0 → 1.0.0) only for a very large change, and only when the maintainer decides.

Pull requests that only touch docs or CI don't bump.

The version lives in six places, which must all match:

- `package.json`
- `package-lock.json` (two places near the top)
- `src-tauri/Cargo.toml`
- `src-tauri/Cargo.lock` (the `mail` package)
- `src-tauri/tauri.conf.json`
- `packaging/arch/PKGBUILD` (`pkgver`, with `pkgrel` back to 1)

## Before opening a pull request

Run the same checks as CI:

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
```

If you touched `src-tauri/`, also run `cargo test`, `cargo fmt --check` and `cargo clippy --all-targets -- -D warnings` there.

If you touched IMAP or SMTP code, also run the end-to-end test against a local [GreenMail](https://greenmail-mail-test.github.io/greenmail/) server. It needs Java 17 or later. Start the server in one terminal:

```sh
curl -LO https://repo1.maven.org/maven2/com/icegreen/greenmail-standalone/2.1.3/greenmail-standalone-2.1.3.jar
java -Dgreenmail.setup.test.all -Dgreenmail.hostname=127.0.0.1 \
  -Dgreenmail.users=alex:secret@example.com,bob:secret@example.com \
  -jar greenmail-standalone-2.1.3.jar
```

Then run the test from `src-tauri/`. It wipes the GreenMail server first, so don't point it at anything else.

```sh
cargo test greenmail -- --ignored
```

For UI changes, check them in the app as well as in tests, and add before and after screenshots to the pull request.

Never commit `.env` or real OAuth credentials.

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

## Guidelines

- Put new code in the feature folder it belongs to. Shared UI goes in `src/components/`, framework-free helpers in `src/lib/`.
- Keep components thin. Move logic into pure functions and cover it with tests next to the file (`name.test.ts`).
- Reuse what exists (`Button`, `IconButton`, `Modal`, `threadActions`, selectors) before adding something new.
- Use the design tokens in `src/styles/tokens.css` rather than hard-coded colors, and [lucide](https://lucide.dev) line icons rather than emoji.
- Write code that explains itself. Put the reason for a change in the commit message or pull request, not in a comment.
- Don't add a dependency without saying why in the pull request. Prefer what the project already uses.
- Anything that renders email content must keep the sandbox and content security policy intact.

## Review

A maintainer reviews every pull request. CI must pass before it can be merged, and it's merged with a rebase so `main` stays linear. See [MAINTAINERS.md](MAINTAINERS.md) for who reviews and how releases are made.

## License

By contributing you agree that your contributions are licensed under the [GPL-3.0-or-later](LICENSE).
