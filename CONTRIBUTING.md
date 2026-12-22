# Contributing

Thanks for helping out. Bug reports, ideas and pull requests are all welcome. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Reporting bugs and asking for features

Open an issue with the **Bug report** or **Feature request** form. For a bug, say which platform and account type (Gmail or IMAP) you were on, and what you expected to happen.

Found a security problem? Don't open an issue. Follow [SECURITY.md](SECURITY.md) instead.

For anything bigger than a small fix, open an issue first so we can agree on the approach before you write the code.

## Setup

Follow [Getting started](README.md#getting-started), then run the app with `npm run tauri dev` or `npm run dev`.

`npm run dev` runs the interface in the browser on demo data, which is the quickest way to work on UI. Gmail needs your own OAuth client in `.env`; IMAP accounts work without one.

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
