# Native desktop platform delivery

## Outcome and scope

Developers should be able to install Rove on Linux, macOS and Windows, author and install plugins, retain work across application upgrades, and receive the same original Harness lifecycle and authorization behavior. This work extends delivery; it does not replace the plugin runtime. Native installation, terminal behavior and versioned upgrades must pass on each claimed platform before that platform is supported publicly.

The existing qualified Linux `alpha.7` runtime and release archives remain retained. Cross-platform work is in progress and has not produced a qualified macOS or Windows application.

## Original Harness mechanisms

`vendor/harness-desktop-release` is a build-only import from the pinned Harness revision. Its original macOS/Windows target resolver, signature validation, notarization, Windows SafeNet/NSIS signing and macOS pnpm CAS rewrite retain their algorithms. The importer replaces only the deployment environment prefix with `ROVE_DESKTOP_`, extracts target declarations and emits TypeScript helpers as ESM. Source and emitted helpers are recorded by the existing Harness integrity gate. This package is not an application or SDK runtime dependency.

Runtime preparation selects the official Node archive and executable for the native target, verifies its SHA-256 against the official release manifest, and executes it before packaging. Windows uses ZIP and `node.exe`; macOS and Linux use tar.gz and `node`. The original fresh-stream copy avoids retaining invalid macOS code-signature inode state from extracted executables. Package preparation still runs on the target OS and architecture; running an x64 Node toolchain on Apple Silicon requires working Rosetta.

macOS uses the original Developer ID signature checks, hardened runtime, application notarization, signed DMG, DMG notarization and Gatekeeper verification. Before packaging, each native Mach-O in the private seed store is signed, its pnpm SHA-512 references are rewritten through the original SQLite transaction, and the graph must install offline again. The final store shards are extracted and signatures verified before seed integrity is regenerated. The source prepared runtime is retained unchanged.

Windows uses the original SafeNet certificate/token signer, SHA-256 timestamped signatures, executable signature-directory repair and NSIS bootstrap signing. The original command file clears token fields before invoking SignTool, and diagnostic output redacts the token. NSIS retains installation-directory selection and differential package support. Signing configuration is withheld from package-preparation subprocesses and supplied to the builder only.

Rove retains its existing application ID, `org.rove.desktop`. Signing identities, Apple accounts and Windows token values must be supplied for the actual Rove publisher; no upstream credentials or deployment destinations are included.

## Native commands and release settings

Build on the target platform using Node 24.19.0 and the repository's pinned pnpm:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test:platform
pnpm test:release
node scripts/prepare-desktop-runtime.mjs .desktop-build/runtime-native
node scripts/package-desktop.mjs .desktop-build/runtime-native .desktop-build/packaging-native
```

The package command selects Linux x64/arm64, macOS x64/arm64 or Windows x64 from the executing Node toolchain. The prepared seed's recorded OS and architecture must match. Unsupported hosts fail before staging. Linux remains AppImage plus tar.gz; macOS uses DMG plus ZIP and its differential blockmap; Windows uses NSIS EXE. Each completed build requires the exact target artifact set and records its hashes and seed inventory. Missing or empty required artifacts cannot produce a completion record. The original function hooks remain executable configuration rather than being dropped by JSON serialization.

macOS requires `ROVE_DESKTOP_MACOS_SIGNING_IDENTITY` without the `Developer ID Application:` prefix, `ROVE_DESKTOP_MACOS_TEAM_ID`, and one complete original Apple notarization credential set: `APPLE_API_KEY`/`APPLE_API_KEY_ID`/`APPLE_API_ISSUER`, `APPLE_ID`/`APPLE_APP_SPECIFIC_PASSWORD`/`APPLE_TEAM_ID`, or `APPLE_KEYCHAIN_PROFILE` with optional `APPLE_KEYCHAIN`.

Windows requires `ROVE_DESKTOP_WINDOWS_CER_FILE`, `ROVE_DESKTOP_WINDOWS_SIGNTOOL`, `ROVE_DESKTOP_WINDOWS_TOKEN_PIN` and `ROVE_DESKTOP_WINDOWS_KEY_CONTAINER`, with the original SafeNet token and driver available on the build host. Missing signing configuration is an error; there is no unsigned release fallback.

An absent `ROVE_DESKTOP_UPDATE_ORIGIN` produces manual-download builds. Configured HTTPS feeds retain `/rove/desktop/linux-x64/` and `/rove/desktop/linux-arm64/`; the original mapping adds `mac-arm64`, `mac-x64` and `win-x64`. Public update hosting remains separate. The staging and verification commands in [Release delivery](116-release-delivery.md) accept all five target layouts. The executable qualification and publication workflows remain Linux x64 only; native execution, signing and upgrade qualification are required before extending them.

## Target artifact delivery

The original Harness upload-plan rules require the exact target version, installer names and completed build record before staging. Rove keeps the application/SDK integrity inventory and applies those same target rules:

| Target | Application artifacts | Configured updater metadata |
| --- | --- | --- |
| Linux x64 | `rove-<version>-linux-x86_64.AppImage`, `rove-<version>-linux-x64.tar.gz` | `<channel>-linux.yml` |
| Linux arm64 | `rove-<version>-linux-arm64.AppImage`, `rove-<version>-linux-arm64.tar.gz` | `<channel>-linux-arm64.yml` |
| macOS x64 / arm64 | `rove-<version>-mac-<arch>.dmg`, `.zip`, `.zip.blockmap` | `<channel>-mac.yml` |
| Windows x64 | `rove-<version>-win-x64.exe` | `<channel>.yml` |

Configured metadata must name exactly one updater artifact with matching version, size and SHA-512: AppImage on Linux, ZIP on macOS, EXE on Windows. Windows also requires the original positive embedded `blockMapSize`. The macOS ZIP blockmap is required and hashed even for manual-download builds; Electron Builder emits it with the ZIP, and the original DMG hook removes the unused DMG blockmap.

Stage each platform into a separate new directory with `pnpm release:stage <packaging> <matching-SDK.tgz> <new-directory>`. `pnpm release:verify <directory>` validates the target-specific files without executing them. Do not merge directories directly: `release.json`, `release-manifest.json`, `SHA256SUMS`, SDK names and macOS channel names are shared across targets. The tag publication workflow uses `release-publication.mjs` to verify each manual-update bundle, prefix target metadata and share the exact Linux-qualified SDK. It checks the flattened assets by reconstructing each original bundle before publishing. See [GitHub Releases](../docs/github-releases.md).

## Required qualification

`.github/workflows/desktop-platforms.yml` configures native macOS arm64/x64 and Windows x64 builds, checks and independent-runtime plugin transactions. It selects the original upstream runner families, asserts the executing Node platform/architecture, and retains native evidence. This does not package signed installers or establish hosted results before it runs.

`.github/workflows/release-publish.yml` adds native macOS arm64/x64 installer jobs
for version tags. A temporary keychain supplies Developer ID signing to the
existing seed and installer hooks. Each job notarizes its output and checks
startup, PTY output and restart from the delivered ZIP before uploading. Full
macOS upgrade/plugin qualification and hosted results remain separate evidence.

The native workflow's pull-request filter covers all application packages,
vendored dependencies, build scripts, tests and root toolchain configuration.
Changes to the terminal or desktop integration packages, runtime providers or
shared test setup therefore request the same native checks as desktop entry
changes. This replaces a narrower filter that omitted those inputs. Actionlint
1.7.11 passes for the revised workflow, and all 6,308 retained application files
remain unchanged. The change is separate from the frozen dev.36 application
candidate; hosted execution remains required. Evidence is in
`.artifacts/workspace-agent-guidance/native-workflow-review.json`.

- Preserve the completed Linux release qualification and its failures while investigating the remaining installation/startup deadlines.
- Validate target selection, signature requirements, original CAS rewrite/recovery, Windows signing configuration, imported provenance and actual Linux Node preparation locally.
- Package Linux with the updated tooling and compare contents, then run native installed/packaged regression journeys.
- Run preparation, packaging, signing, initial startup, terminal input, plugin install/update/removal, work retention and adjacent-version upgrades on native macOS and Windows hosts.
- Execute the configured native publication jobs with actual signing credentials, inspect their hosted evidence, and validate full plugin/update/relaunch journeys on each platform.

Focused portable helper tests can prove integration logic and retained algorithms. They cannot establish Apple notarization, Windows signatures, native PTY behavior or platform release readiness. These remain required work, alongside the full [product completion plan](09-product-completion.md).

## Current evidence

Five platform-helper tests and the original two packaging tests pass on Linux. The imported TypeScript helpers and release Electron tests pass typechecking. Two independent imports reproduce all 14 build-only source/artifact/manifest records, alongside the existing 5,021 application import records. The subsequent target-mapping integration changes only the three recorded update-feed source/declaration/runtime files. The frozen dependency change adds only the build helper importer and its desktop-tools reference; all existing package and snapshot records are unchanged. The helper's 15 new external package records remain build-only.

Actual Linux Node preparation verifies the retained official `24.19.0` archive, writes the executable through a fresh stream and successfully runs it. Its SHA-256 is `f625d97cd707df4ff96254916fbc5ff014f09c09effe5a1e0ca8f6d41a8789d4`. Evidence is in `.artifacts/desktop-platform/`. Actionlint passes the native-platform and Linux release workflows. No native macOS/Windows execution or signed installer is claimed.

The updater target mapping compiles and passes all five target checks in an isolated desktop import. After the Linux qualification finishes, the three changed source/declaration/runtime files are materialized through that importer; all 5,035 import records pass. The Linux packaging run using `.desktop-build/runtime-conversation-deletion-release` completes at `.desktop-build/packaging-platform-tooling`. Its 255 seed entries, 802 portable files/modes/links and both archive hashes match. Three sequential packaged Electron scenarios pass: actual AppImage startup and PTY use, conversation deletion/restart with retained drafts, and the manual-update message preserving the terminal and draft. Screenshots and receipts are retained under `.artifacts/desktop-platform/smoke/`.

This packaging run uses retained alpha.7 application bytes. The current-source comparison remains explicitly failed for `lib/update-feed.js`, `lib/update-feed.d.ts` and their `UPSTREAM.md` provenance because current source adds native feed targets. `packaging-verification.json` records the successful retained-runtime comparison separately; neither that run nor the matching SDK staging claims a current-source release. The prepared default and all predecessor archives remain unchanged.

The later artifact-collection extension preserves Linux's exact filenames and requires macOS's ZIP blockmap. Six platform-helper, two packaging and nineteen release-integrity cases pass locally, including all five target layouts, configured/manual delivery, corrupted metadata and blockmaps, unsupported/duplicate target records, and refusal to run native bundles through the Linux-only qualifier. Linux AppImage naming is checked against the installed Electron Builder implementation. The exact retained Linux application and SDK also pass real staging and byte verification at `.artifacts/desktop-platform/staged-linux`. These checks do not execute native installers. Native CI now includes the release-integrity suite; hosted execution remains pending.
