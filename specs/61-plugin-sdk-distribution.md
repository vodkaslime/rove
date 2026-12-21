# Plugin SDK distribution

The developer-facing [SDK compatibility guide](../docs/plugin-compatibility.md) explains how to select the matching application/SDK pair, inspect its recorded versions, upgrade an author project and state the plugin's tested compatibility. Public distribution and broader version coverage remain separate requirements.

## Author workflow

An author can create, compile, move and export a plugin without the Rove checkout. `pnpm sdk:pack [output-directory]` prepares `rove-create-plugin-<version>.tgz` and its SHA-256 checksum; the default output is `.artifacts/sdk`. The initializer is an ordinary npm archive with a `rove-create-plugin` executable and an exact pnpm dependency. It can be installed through a local package dependency or invoked with `pnpm --package /absolute/path/to/archive.tgz dlx rove-create-plugin /path/to/new-project`.

The SDK archive contains the TypeScript Host/TSX Client starter, original compiled Harness SDK packages, a resolved pnpm lockfile, and an integrity inventory. Package identities and compiler faces remain those documented in [Plugin authoring](29-plugin-authoring.md) and [Harness package compatibility](60-harness-package-compatibility.md). No application runtime, plugin loader, isolation mechanism or package-installation policy is replaced.

The maintained packer includes Rove's root MIT license in the initializer archive and at `.rove-sdk/LICENSE` in generated author projects. The initializer manifest declares MIT; bundled third-party packages retain their own notices. This corrects a verified omission in the retained dev.6 SDK archive. The correction has separate preparation and consumption evidence under `.artifacts/sdk-license-correction`; it does not rewrite that retained archive or its ongoing release qualification. Public delivery requires a new version containing the correction.

The corrected development archive passes exact manifest/license inspection and the independent creation, cancellation/retry, migration, alpha.9 upgrade, relocation, compilation and export journey in 80.8 seconds. The installed initializer and generated author workspace retain the original license bytes. Its checksum and original failure-free consumption log are recorded in `.artifacts/sdk-license-correction/checkpoint.json`; this separate development result does not qualify the retained release archive.

The generated workspace carries `.rove-sdk/release.json`, recording its Rove version, Harness source revision, pnpm version and package list. Its local tarball overrides remain relative after relocation. The creator and downloaded archive can be removed after creation. `pnpm build`, `pnpm dev` and ordinary package export continue to use the matching original toolchain.

The initializer also provides [Legacy plugin migration](62-legacy-plugin-migration.md) for earlier author projects. This explicit copy-and-rebuild operation is separate from creating a fresh frozen workspace and from upgrading an installed desktop profile.

[Plugin SDK upgrades](106-plugin-sdk-upgrades.md) provides the explicit `upgrade` command for existing workspaces with canonical package identities. It updates a separate copy using the selected initializer's SDK, retains author source and dependencies, and records the build result. Standalone, source-authoring and managed desktop workflows pass on Linux. [Versioned release upgrades](107-versioned-release-upgrades.md), [Actual AppImage release upgrades](109-appimage-release-upgrades.md) and [Native profile restoration](110-update-profile-restoration.md) record actual author upgrades from `alpha.2` through `alpha.5`, using each exact retained SDK archive. [PTC and accessibility release](113-ptc-accessibility-release.md) adds the qualified `alpha.5` → `alpha.6` author upgrade. [Conversation deletion release](115-conversation-deletion-release.md) qualifies the `alpha.6` → `alpha.7` upgrade. [Workspace windows release](120-workspace-windows-release.md) qualifies `alpha.7` → `alpha.8` with the latest exact SDK archive in the complete Linux release command. Public distribution and the original application release transaction retain their separate owners.

## Preparation and installation

`scripts/plugin-sdk.mjs` owns preparation for both the release archive and the existing `pnpm plugin:create` convenience command. It packs the template's first-party dependency closure, seeds registry snapshots from the repository lockfile, and resolves the final template lockfile with lifecycle scripts disabled. The root release and initializer versions and pnpm versions must agree. A prepack check refuses a missing or damaged template; directly packing the unprepared source initializer is unsupported.

The initializer verifies every template file before creating a destination. It refuses existing paths, copies the template, writes the author `.gitignore`, and installs with its pinned pnpm using `--ignore-scripts --frozen-lockfile`. Installation does not resolve newer dependency versions. An install failure or cancellation leaves the created directory available for inspection and retry. `--no-install` skips dependency installation; `--offline` requires an already populated dependency store. Initial acquisition of the initializer and registry dependencies can need network access.

Inventory hashes detect damage and mismatched release contents, not publisher authenticity. The archive checksum accompanies the artifact for download verification; there is no signed public release channel yet. The initializer package is private and has not been published to npm. Existing plugin workspaces are never automatically rewritten or upgraded.

## Qualification and remaining work

`pnpm test:sdk` exercises actual packing, archive installation outside the checkout, the documented `pnpm dlx` command, creation in paths containing spaces, frozen dependency installation, overwrite refusal, corrupted-archive refusal before directory creation, offline failure and manual retry. On Unix it also holds an actual registry request and cancels the initializer, checking its exit and retained workspace. It removes the creator and release archive before compiling, checks original Host/Client/Typert output, relocates the author project, reinstalls offline, compares emitted artifacts and exports the plugin as an ordinary npm package.

The existing source authoring scenario continues to exercise the shared creator, compilation failures, original Host/Client HMR, reflection and actual UI. The managed Client reflection scenario now creates its author workspace from the distributed initializer, removes the initializer before compilation, exports the plugin, and installs it through the original registry transaction. It exercises interaction, Agent discovery/composition, page reload and removal in the installed application.

Linux verification passed the standalone SDK integration, the complete source authoring/HMR Electron scenario, and the managed Client reflection scenario against the existing qualified 199-package runtime. The generated API gate and all 4,286 Harness import hashes passed. Source and installed screenshots were reviewed. The root lockfile changed only for the new initializer workspace and its pinned pnpm package; the application's dependency graph was not re-resolved. A final SDK archive and checksum are retained under `.artifacts/sdk`.

The Linux workflow `.github/workflows/plugin-sdk.yml` runs independent author qualification and retains the release archive/checksum as CI artifacts. Pull-request coverage includes all first-party packages and vendor packages, build scripts, tests, root toolchain configuration and the root license shipped in the archive. The earlier filter covered only three first-party package directories and omitted shared configuration and license changes. Hosted execution is not yet qualified. [Installed profile migration](63-installed-profile-migration.md) now covers known previous profiles and user preset generations. Public artifact hosting/npm ownership, release promotion, automatic SDK upgrades, real-model generation quality and non-Linux qualification remain in the full [product completion plan](09-product-completion.md). Local bundle installation is implemented in [Local plugin packages](79-local-plugin-packages.md). This SDK archive provides independent authoring; it does not establish availability of public Rove application installers or general compatibility with arbitrary Harness versions.

[SDK release discovery](176-sdk-release-discovery.md) now qualifies explicit
release checks and verified downloads in the local dev.40 archive. The installed
downloaded initializer reports a dev.39 update, upgrades an edited author copy,
and reports the current version afterward without changing the original source.
Relocated offline build/export and the existing recovery checks pass. The
archive and matching runtime are retained separately; the prepared default stays
dev.20. Matching desktop release qualification and public distribution remain
open.
