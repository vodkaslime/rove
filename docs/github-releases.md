# Publish desktop installers with GitHub Actions

The **Publish Rove release** workflow builds native installers when a `v*` tag is
pushed. It publishes one GitHub Release only after all required jobs pass.
Normal branch pushes and pull requests do not publish releases.

| Platform | GitHub runner | Downloads |
| --- | --- | --- |
| Linux x64 | `ubuntu-22.04` | AppImage, `.deb`, `.rpm`, and portable `.tar.gz` |
| macOS Apple Silicon | `macos-15` (arm64) | Signed, notarized `.dmg` and `.zip` |
| macOS Intel | `macos-15-intel` (x64) | Signed, notarized `.dmg` and `.zip` |

Each release also includes the matching independent plugin SDK, platform
manifests, update sidecars and `SHA256SUMS`. Linux arm64 and Windows installers
are outside this publication matrix. Builds use manual updates; GitHub Releases
does not configure Rove's separate generic automatic-update feed.

## One-time repository setup

1. Push the project source, lockfile, vendor sources and `.github/workflows` to
   your GitHub repository. Configure its `origin` remote locally. Do not commit
   local profiles, credentials, `.artifacts`, `.desktop-build`, or personal notes.
2. Enable GitHub Actions. Repository/organization policy must allow the actions
   in the workflow and `contents: write` for its publication job. No personal
   access token is required: it uses the short-lived `GITHUB_TOKEN`.
3. Under **Settings → Environments**, create `release-macos` and
   `release-publish`. Restrict their deployment tags to `v*`. Leave required
   reviewers unset for fully automatic releases, or add reviewers if your
   publishing policy requires a pause.
4. Add the following environment secrets to **release-macos**:

| Secret | Value |
| --- | --- |
| `MACOS_CERTIFICATE_P12_BASE64` | Base64-encoded export of your **Developer ID Application** certificate and its private key (`.p12`) |
| `MACOS_CERTIFICATE_PASSWORD` | Nonempty password protecting that `.p12` export |
| `ROVE_DESKTOP_MACOS_SIGNING_IDENTITY` | Certificate qualifier such as `Example Company (ABCDEFGHIJ)`, without the `Developer ID Application:` prefix |
| `ROVE_DESKTOP_MACOS_TEAM_ID` | Your ten-character Apple Developer Team ID |
| `APPLE_ID` | Apple account used for notarization |
| `APPLE_APP_SPECIFIC_PASSWORD` | App-specific password for that Apple account |

5. Add the OAuth application values as repository Actions secrets in
   **Settings → Secrets and variables → Actions → Repository secrets**. The
   Linux reusable workflow inherits these secrets from the publication
   workflow, and the macOS jobs read the same names:

| Secret | Value |
| --- | --- |
| `ROVE_GMAIL_CLIENT_ID` | The public Google Desktop OAuth client ID |
| `ROVE_GMAIL_CLIENT_SECRET` | The Google Desktop OAuth client secret, if the provider requires it |
| `ROVE_MICROSOFT_CLIENT_ID` | The public Microsoft Entra desktop client ID, when configured |
| `ROVE_MICROSOFT_CLIENT_SECRET` | The Microsoft client secret, when configured |

The mail package replaces its build constants during `pnpm build`; the values
are included in the resulting native package just like a native mail client,
while remaining absent from the repository and Git history. If these secrets
are unset, the release still builds, but the corresponding OAuth provider asks
for a client ID in its account dialog.

Export the certificate **with its private key** from Keychain Access on your Mac.
For example, copy the encoded export directly to the clipboard with
`base64 -i DeveloperIDApplication.p12 | pbcopy`, then paste it into the secret.
The workflow supplies `APPLE_TEAM_ID` from the same Team ID secret.
Apple Developer membership and valid Developer ID credentials are required.

The original Harness signing rules remain in force. Missing credentials fail the
macOS job; there is no unsigned release fallback. The workflow imports the
certificate into a temporary keychain so both native seed signing and
electron-builder can use it, then deletes that keychain even after failure.
Signing/notarization credentials are scoped to the steps that need them and are
never uploaded as artifacts. The signing environment is used only by tag-bound
publication, not by pull-request checks.

## Publish a version

Update and commit the intended source and release versions first. The root,
`apps/desktop`, `packages/runtime` and `packages/create-plugin` versions must
match; update the lockfile with package manifest changes. The tag must match
that committed version exactly.

```sh
git push origin HEAD
version="$(node -p "require('./package.json').version")"
git tag "v$version"
git push origin "v$version"
```

For example, the current `0.1.0-alpha.10-dev.40` version requires the tag
`v0.1.0-alpha.10-dev.40`. Semantic prereleases are marked **Pre-release** on
GitHub; stable versions are published as normal releases. Do not retag an
already published version.

Open **Actions → Publish Rove release** to follow the jobs. After they succeed,
open **Releases → the version → Assets** to download installers. For predecessor
upgrade coverage on tag pushes, set the repository Actions variable
`RELEASE_PREVIOUS_TAG` to the earlier published tag before pushing the new tag.
Leave it unset for the first release. A manual dispatch from an unpublished
version tag can override it with `previous_tag`; do not dispatch a second
publication while the tag-triggered run is active. The independent **Qualify
desktop release** workflow can also check a predecessor without publishing.

The build can take substantial time: Linux runs the existing full desktop
qualification, and macOS prepares native runtimes and waits for Apple's notary
service. A single failed target prevents public publication. GitHub-hosted macOS
runner availability and Actions usage limits apply.

## What the workflow verifies

- Version/tag agreement is checked before native builds begin.
- Linux retains its full source, installed, portable, AppImage, DEB, RPM and SDK
  qualification workflow. An explicitly selected predecessor uses the existing
  upgrade checks.
- Both macOS jobs build and typecheck on the matching CPU architecture, check
  packaging helpers, and retain the original seed-signing, application-signing,
  hardened-runtime, notarization and DMG verification hooks. A smoke test opens
  the application extracted from the actual ZIP, executes a PTY command and
  checks session/output restoration after restart with an isolated profile.
  This is not full macOS plugin, update or real-model qualification.
- Publication downloads those exact bytes. The Linux-qualified SDK is shared
  unchanged with both macOS bundles. Source revision, target set, versions and
  checksums are verified again before upload; mismatches stop publication.
- Shared metadata names become `linux-x64-*`, `mac-arm64-*` and `mac-x64-*`.
  Installer filenames remain unchanged. The original per-target inventories
  can be reconstructed and verified; older Linux-only releases still work as
  predecessors. A combined `release-manifest.json` keeps the existing plugin
  SDK discovery URL and its size/hash verification working. No native bundle
  is overwritten by another platform's files.
- Upload happens to a draft first. Only a completed upload makes the release
  public. An existing release is never overwritten. If uploading fails and
  leaves a draft, inspect/delete that draft before rerunning the failed job.

To verify an individual download, compare `sha256sum <file>` on Linux or
`shasum -a 256 <file>` on macOS with its line in `SHA256SUMS`. When all assets are
downloaded into one directory, use `sha256sum --check SHA256SUMS` or
`shasum -a 256 --check SHA256SUMS`. Checksums detect changed bytes; they do not
replace the macOS Developer ID signature.

The repository configuration alone does not establish successful GitHub or
macOS execution. The first hosted run must pass with the actual repository and
publisher credentials before these installers can be considered delivered.
