# Contributing

Thanks for helping out. Bug reports, ideas and pull requests are all welcome.

## Setup

Follow [Getting started](README.md#getting-started), then run the app with `npm run tauri dev` or `npm run dev`.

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

Never commit `.env` or real OAuth credentials.

## Guidelines

- Put new code in the feature folder it belongs to. Shared UI goes in `src/components/`, framework-free helpers in `src/lib/`.
- Keep components thin. Move logic into pure functions and cover it with tests next to the file (`name.test.ts`).
- Reuse what exists (`Button`, `IconButton`, `Modal`, `threadActions`, selectors) before adding something new.
- Use the design tokens in `src/styles/tokens.css` rather than hard-coded colors.
- Keep pull requests focused on one change, with a short, plain commit message.

## License

By contributing you agree that your contributions are licensed under the [GPL-3.0-or-later](LICENSE).
