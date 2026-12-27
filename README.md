<div align="center">

<img src="src/assets/app-icons/classic.svg" alt="" width="112" />

# Nav Mail

**Mail that minds its own business.**

A fast, open source mail app for macOS, Windows and Linux.

### [navmail.app](https://navmail.app)

</div>

![Nav Mail inbox with a thread open](docs/screenshot.png)

## Built to be fast

- **Opens from disk.** Your mail is kept in a local SQLite cache, so the inbox is there before the network is.
- **Never waits for the server.** Archive, star or delete and the app moves on. Changes are saved locally and sent in the background, even if you were offline.
- **Searches as you type.** A full-text index on your computer covers cached mail, and your provider is searched for the rest.
- **Stays smooth in big inboxes.** Conversations are drawn 50 at a time as you scroll, not all at once.
- **Hears about new mail right away.** The server tells the app when mail arrives (IMAP IDLE), with a sync every minute as a backup.
- **Small and native.** Rust does the work and your system's own web view draws it, so no browser is bundled. On an Apple silicon Mac the app is 11 MB, from a 6 MB download.

## What it does

- Gmail and any IMAP account, together in one inbox
- Every common action on the keyboard: press `?` to see the shortcuts, or `⌘K` / `Ctrl+K` to search and jump anywhere
- Snooze, send later, undo send, and reminders when nobody replies
- Smart views, labels, muted threads, blocked senders and one-click unsubscribe
- Remote images blocked until you allow them
- No server of ours in between: the app talks straight to your mail provider, and sign-ins stay in your system's keychain

When you add an address on a domain Nav Mail doesn't know, it looks the mail servers up. That sends the part after the @, and nothing else, to Cloudflare's DNS service, [Thunderbird's list of mail servers](https://autoconfig.thunderbird.net) and the domain itself.

See more, and play with a sample inbox, at [navmail.app](https://navmail.app).

## Download

Get the latest version from [Releases](https://github.com/Twel12/nav-mail/releases/latest).

| System  | File                                                                                     |
| ------- | ---------------------------------------------------------------------------------------- |
| macOS   | `.dmg`, for Apple silicon and Intel                                                      |
| Windows | `.exe`                                                                                   |
| Linux   | `.deb` for Debian and Ubuntu, `.rpm` for Fedora, `.pkg.tar.zst` for Arch, or `.AppImage` |

The builds aren't signed yet, so your system warns you the first time you open the app:

- **macOS:** try to open it once, then go to System Settings → Privacy & Security and choose **Open Anyway**.
- **Windows:** choose **More info**, then **Run anyway**.

Google is still reviewing Nav Mail. Until it's approved, signing in to Gmail may show an "unverified app" warning, and only 100 people can sign in.

On Fedora, use the `.rpm`. The AppImage can crash there when it draws emoji.

## Build it yourself

You need Node.js 24+, Rust and the [Tauri system dependencies](https://tauri.app/start/prerequisites/).

```sh
npm install
npm run tauri build
```

IMAP accounts work straight away. Signing in with Google needs your own client ID first: see how to [connect Gmail](CONTRIBUTING.md#connecting-gmail).

## Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately, as described in [SECURITY.md](SECURITY.md).

## License

[GPL-3.0-or-later](LICENSE)
