# Security

Nav Mail handles mail account access, so security reports are very welcome.

## Reporting a vulnerability

Please don't open a public issue. Report it privately instead, either:

- through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**, or
- by email to [shivansh@twel12.dev](mailto:shivansh@twel12.dev).

Include what you can of:

- what the problem is and what an attacker could do with it
- steps or a sample email that shows it
- the Nav Mail version and your operating system

A maintainer will reply, keep you posted while it's fixed, and credit you in the fix unless you'd rather not be named.

## Supported versions

Only the latest version gets security fixes.

## What's in scope

- Access to Gmail tokens or IMAP passwords, which Nav Mail keeps in the system keychain
- Email content escaping its sandbox, for example running scripts or reaching the app's commands
- Ways around the remote image blocking, the sender warnings or the link warnings
- Attachments saved without the operating system's download protections
- Anything that lets one account read or send as another

Builds made with the Build workflow contain the Google OAuth client on purpose. Desktop apps can't keep that client secret, which is why the builds are only shared privately.
