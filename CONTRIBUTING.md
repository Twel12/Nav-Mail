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

Never commit `.env` or real OAuth credentials.

## Guidelines

- Put new code in the feature folder it belongs to. Shared UI goes in `src/components/`, framework-free helpers in `src/lib/`.
- Keep components thin. Move logic into pure functions and cover it with tests next to the file (`name.test.ts`).
- Reuse what exists (`Button`, `IconButton`, `Modal`, `threadActions`, selectors) before adding something new.
- Use the design tokens in `src/styles/tokens.css` rather than hard-coded colors.
- Keep pull requests focused on one change, with a short, plain commit message.

## License

By contributing you agree that your contributions are licensed under the [GPL-3.0-or-later](LICENSE).
