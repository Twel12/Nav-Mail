# Maintainers

| Name             | GitHub                              | Email                                             | Area       |
| ---------------- | ----------------------------------- | ------------------------------------------------- | ---------- |
| Shivansh Agarwal | [Twel12](https://github.com/Twel12) | [shivansh@twel12.dev](mailto:shivansh@twel12.dev) | Everything |

## What maintainers do

- Review and merge pull requests
- Triage issues: label them, ask for missing details, close duplicates
- Make releases
- Look after the repository secrets and the Google OAuth client
- Handle security reports and enforce the [Code of Conduct](CODE_OF_CONDUCT.md)

## Reviewing pull requests

- CI has to pass: the `web`, `tauri` and `audit` jobs.
- A pull request needs one maintainer approval. While there is only one maintainer, they can merge their own pull requests once CI passes.
- Merge with **Rebase and merge** so `main` stays a straight line of commits.
- A pull request that changes the app ends with one version bump commit. See [Versions](CONTRIBUTING.md#versions).
- A new dependency needs a reason in the pull request. Prefer what the project already uses.

## Releasing

1. Merge the pull request that bumps the version, and check that CI on `main` is green.
2. Run the **Release** workflow on `main`, from the Actions tab or with:

   ```sh
   gh workflow run release.yml --ref main
   ```

3. It builds the macOS universal DMG, the Windows installer, and the Linux AppImage, `.deb`, `.rpm` and Arch package, then publishes them as a GitHub release tagged with the version. It stops if that version is already released.
4. Download a build from the release and check that it opens and signs in to Gmail.

## Secrets

The Release workflow reads `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from the repository secrets. Nothing else uses them.

Every build contains the client, so anyone can read it from a release. Google doesn't treat a desktop app's client secret as confidential.

If someone misuses the client, create a new client secret in the Google Cloud console, delete the old one, and update the repository secret. Builds made with the old secret stop signing in to Gmail.

## Becoming a maintainer

Contributors who have landed several good pull requests and helped review others can be invited by an existing maintainer. Accepting means adding yourself to the table above in a pull request.

Maintainers who step back move themselves out of the table the same way.
