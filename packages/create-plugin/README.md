# Rove plugin initializer

This package creates an independent TypeScript/TSX plugin workspace from a matching Rove SDK archive. It carries the starter, packed SDK packages, a resolved dependency lockfile and a versioned file inventory. Compilation, Typert generation, Client bundling and development watching use the original Harness tools. [Choose the SDK for your target application](../../docs/plugin-compatibility.md) before creating or upgrading a project.

With Node.js 22.19 or later in the 22 series, or Node.js 24 or later, and pnpm installed:

```sh
rove_sdk=/absolute/path/to/matching-rove-sdk.tgz
pnpm --package "$rove_sdk" dlx rove-create-plugin /absolute/path/my-plugins
cd /absolute/path/my-plugins
pnpm build
```

The archive is produced by `pnpm sdk:pack` in the Rove repository. It is not yet published to npm or a public release host. The package remains private until public distribution is configured. Creating and building a plugin from the archive requires no Rove checkout; running its interface still requires a compatible Rove application. The starter README describes source-app development and package export.

When rebuilding a development archive at the same path and version, add `--config.dlx-cache-max-age=0` before `--package` to avoid pnpm reusing an older initializer from its command cache. Public releases must use a new version instead of replacing an existing archive.

The initializer installs its own pinned pnpm dependency and uses it for the new workspace. Initial installation can need registry access. `--no-install` writes the project without installing dependencies. `--offline` limits the workspace installation to an already populated pnpm store; it does not provision the initializer or its dependencies offline.

The destination must be new and its parent must exist. Template integrity is verified before creation, including the local SDK archives and lockfile. Existing directories are never overwritten. An installation failure or cancellation retains the new project; run `pnpm install --ignore-scripts --frozen-lockfile` there to retry. Dependency lifecycle scripts are skipped. The inventory detects damaged or mismatched contents; it is not a publisher signature.

Keep `.rove-sdk` and `pnpm-lock.yaml` with the author project. They contain the matching SDK, its Rove version and pinned Harness revision, and the exact registry dependency graph. Projects can move to another directory without linking to the creator or the Rove checkout.

SDK distributions include Rove's MIT license, and generated projects retain it at `.rove-sdk/LICENSE` for the Rove-supplied initializer and starter code. Bundled third-party packages retain their own license notices. Choose the license for your own plugin separately.

An upgrade retains the supplied license when its bytes match the selected SDK's verified copy, including projects from earlier SDKs that did not list the license in archive ownership metadata. A changed `.rove-sdk/LICENSE` requires review and is never silently overwritten. Keep your own plugin's license with its package.

To update a workspace that already uses canonical package identities, select the new SDK archive explicitly:

```sh
rove_sdk=/absolute/path/to/target-rove-sdk.tgz
pnpm --package "$rove_sdk" dlx rove-create-plugin upgrade /absolute/path/my-plugins /absolute/path/upgraded-plugins
```

The command preserves the original workspace, updates a separate copy and builds it. It replaces SDK-owned archives and aligns SDK dependency declarations, including peers, with the selected release. Custom dependencies, scripts, source and assets remain. Conventional package `lib`/`dist` output is rebuilt. Git metadata, installed dependencies and incremental compiler caches are omitted; source links require manual resolution. Review `.rove-sdk/upgrade.json`, changed manifests and the new lockfile before testing and exporting the plugins.

An unavailable dependency or failed build retains the working copy and its last operation phase. Repair it with `pnpm install --ignore-scripts --no-frozen-lockfile` and `pnpm build` as appropriate; a manual repair does not rewrite the earlier report. `--offline` requires cached registry dependencies. Upgrade does not discover releases, modify installed applications, migrate arbitrary source APIs or establish runtime compatibility merely because compilation passed. Older rescoped workspaces use `migrate` first.

## Check and download an SDK release

These commands are implemented in dev.40 development source. They are not included in the frozen dev.39 SDK archive. The dev.40 distribution and independent archive qualification remain required; public release hosting is not configured.

Supply the `release-manifest.json` URL from a release host you trust. There is no built-in public channel. In an initializer that includes these commands:

```sh
rove-create-plugin check-updates /absolute/path/my-plugins "$rove_release_manifest_url"
rove-create-plugin download-sdk "$rove_release_manifest_url" /absolute/path/sdk-download
```

`check-updates` reads the project's `.rove-sdk/release.json` and prints JSON containing `currentVersion`, `status` and `release`. Status is `update-available`, `current` or `channel-older`, using semantic-version precedence, including numeric prerelease ordering. The selected channel determines which release is compared; the command does not search multiple channels or modify the project.

`download-sdk` prints the verified archive's absolute `archive` path and release metadata. The new destination contains the archive, its `.sha256` sidecar and `sdk-download.json`. Its parent must exist. Existing destinations, including one created while the transfer is running, are preserved. Transfer errors, size/checksum mismatches and cancellation remove this command's temporary files; a failure while writing a newly created destination also removes that incomplete destination. Downloaded code is not executed. Select the returned archive explicitly for the existing `upgrade` command above.

Both commands require HTTPS or loopback HTTP URLs without embedded credentials or fragments, and check redirect destinations before following them. Manifest reads are limited to 1 MiB and thirty seconds; archive transfers have a ten-minute timeout and must match the manifest's byte count and SHA-256. The manifest identifies exactly one SDK archive for an exact Rove version and pinned Harness revision. Release aliases resolve the SDK beside the requested manifest URL, before asset redirects. A channel changing during download may fail checksum verification; repeat discovery against the intended release. Checksums detect mismatched downloads, not publisher identity or compatibility with every plugin. `SIGINT`/`SIGTERM` cancel with exit code 130; other errors exit 1. These commands do not accept `--offline`.

## Migrate a legacy author project

To migrate a project created with the earlier Rove SDK that used `@rove/cordis` and `@rove/harness-*` runtime package names:

```sh
rove_sdk=/absolute/path/to/target-rove-sdk.tgz
pnpm --package "$rove_sdk" dlx rove-create-plugin migrate /absolute/path/old-plugins /absolute/path/upgraded-plugins
```

The destination must be new and outside the source workspace. The command copies the project, updates known package dependencies, static source imports/exports/type augmentations and Cordis entry names, installs the current SDK, and builds using the original Harness toolchain. The source project is never changed. Git metadata, dependency installations and incremental compiler caches are not copied; source symlinks require manual resolution before migration.

Migration preserves custom dependency constraints but resolves a new lockfile starting from the current SDK baseline. Review the lockfile and `.rove-sdk/migration.json` before publishing. Ordinary code strings are preserved and reported when they still name a legacy package; computed imports and custom runtime registration code may need manual edits. Generated output is rebuilt, not relabeled. A failed install or build leaves the working copy and report for repair. `--offline` requires cached dependencies. This command does not migrate installed desktop profiles, user preset folders, saved dynamic modules or source-free compiled plugins.
