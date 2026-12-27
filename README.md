<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.png" />
    <img src="docs/readme/hero-light.png" alt="Nav Mail: mail that minds its own business. The inbox, with a girl peeking over the top of the window." width="100%" />
  </picture>
</p>

<p align="center">
  <b>Nav Mail</b> is a fast, open source mail app for macOS, Windows and Linux.<br />
  Gmail and any IMAP account, together in one inbox.
</p>

<p align="center">
  <a href="https://navmail.app/download"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/download-dark.png" /><img src="docs/readme/download-light.png" alt="Download" width="124" /></picture></a>
  &nbsp;
  <a href="https://navmail.app"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/try-dark.png" /><img src="docs/readme/try-light.png" alt="Try it in your browser" width="206" /></picture></a>
</p>

<br />

<table>
  <tr>
    <td width="33%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/readme/search-dark.png" />
        <img src="docs/readme/search-light.png" alt="Searching for an invoice from the command bar" width="100%" />
      </picture>
      <h3>Find anything</h3>
      Press <kbd>⌘K</kbd> or <kbd>Ctrl K</kbd> to search and jump anywhere. Press <kbd>?</kbd> for every other shortcut.
    </td>
    <td width="33%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/readme/later-dark.png" />
        <img src="docs/readme/later-light.png" alt="Snoozing an email until later today, tomorrow or next week" width="100%" />
      </picture>
      <h3>Deal with it later</h3>
      Snooze, send later, undo send, and get a reminder when nobody replies.
    </td>
    <td width="33%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/readme/private-dark.png" />
        <img src="docs/readme/private-light.png" alt="A newsletter with its remote images hidden" width="100%" />
      </picture>
      <h3>Keep it private</h3>
      Remote images stay blocked until you allow them. Block senders and unsubscribe in one click.
    </td>
  </tr>
</table>

## Built to be fast

<table>
  <tr>
    <td nowrap><b>Opens from disk</b></td>
    <td>Your mail is kept in a local SQLite cache, so the inbox is there before the network is.</td>
  </tr>
  <tr>
    <td nowrap><b>Never waits</b></td>
    <td>Archive, star or delete and the app moves on. Changes are sent in the background, even if you were offline.</td>
  </tr>
  <tr>
    <td nowrap><b>Searches as you type</b></td>
    <td>A full-text index on your computer covers cached mail, and your provider is searched for the rest.</td>
  </tr>
  <tr>
    <td nowrap><b>Hears about new mail</b></td>
    <td>The server tells the app when mail arrives (IMAP IDLE), with a sync every minute as a backup.</td>
  </tr>
  <tr>
    <td nowrap><b>Stays smooth</b></td>
    <td>Conversations are drawn 50 at a time as you scroll, however big the inbox.</td>
  </tr>
  <tr>
    <td nowrap><b>Small and native</b></td>
    <td>Rust and your system's own web view, with no browser bundled. On an Apple silicon Mac the app is 11 MB.</td>
  </tr>
</table>

## No server in between

Nav Mail talks straight to your mail provider. Your mail is cached on your computer, and sign-ins stay in your system's keychain.

When you add an address on a domain Nav Mail doesn't know, it looks the mail servers up. That sends the part after the @, and nothing else, to Cloudflare's DNS service, [Thunderbird's list of mail servers](https://autoconfig.thunderbird.net) and the domain itself.

## Pick your icon

Choose who sits in your Dock, under Settings → General.

<p>
  <img src="src/assets/app-icons/classic.svg" alt="" width="60" />
  <img src="src/assets/app-icons/glasses.svg" alt="" width="60" />
  <img src="src/assets/app-icons/buns.svg" alt="" width="60" />
  <img src="src/assets/app-icons/curls.svg" alt="" width="60" />
  <img src="src/assets/app-icons/ginger.svg" alt="" width="60" />
  <img src="src/assets/app-icons/night.svg" alt="" width="60" />
  <img src="src/assets/app-icons/glance.svg" alt="" width="60" />
  <img src="src/assets/app-icons/letter.svg" alt="" width="60" />
  <img src="src/assets/app-icons/minimal.svg" alt="" width="60" />
</p>

## Download

Get the latest version from [navmail.app/download](https://navmail.app/download), or from [Releases](https://github.com/Twel12/nav-mail/releases/latest).

| System  | File                                                                                     |
| ------- | ---------------------------------------------------------------------------------------- |
| macOS   | `.dmg`, for Apple silicon and Intel                                                      |
| Windows | `.exe`                                                                                   |
| Linux   | `.deb` for Debian and Ubuntu, `.rpm` for Fedora, `.pkg.tar.zst` for Arch, or `.AppImage` |

<details>
<summary><b>Opening it for the first time</b></summary>

The builds aren't signed yet, so your system warns you the first time you open the app:

- **macOS:** try to open it once, then go to System Settings → Privacy & Security and choose **Open Anyway**.
- **Windows:** choose **More info**, then **Run anyway**.

</details>

> [!NOTE]
> Google is still reviewing Nav Mail. Until it's approved, signing in to Gmail may show an "unverified app" warning, and only 100 people can sign in.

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
