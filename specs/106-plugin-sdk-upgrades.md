# Upgrade an existing plugin author workspace

**Status:** Qualified through the standalone SDK, source authoring and managed desktop workflows on Linux. [Versioned release upgrades](107-versioned-release-upgrades.md) records the subsequent actual `alpha.2` → `alpha.3` SDK/application qualification and current prepared default. The full product completion plan stays active.

## Author workflow

Use a selected SDK initializer archive to update an existing canonical Rove plugin workspace:

```sh
pnpm --package /absolute/path/rove-create-plugin-0.1.0-alpha.3.tgz dlx rove-create-plugin upgrade /path/to/my-plugins /path/to/upgraded-plugins
```

The command preserves the original workspace and builds a separate copy. Review `.rove-sdk/upgrade.json`, package manifests and the new lockfile, then test and export the rebuilt plugins. It accepts `--offline` when registry dependencies are cached. Existing destinations and destinations inside the original workspace are refused. Legacy package identities still use the existing `migrate` command first.

The selected archive supplies the target release. This works for an explicitly chosen updated SDK build even when its release version is unchanged; it does not discover updates, infer compatibility with future releases or publish packages. Public SDK distribution remains separate work.

## Ownership and retained author work

The initializer reuses its existing copy, pnpm installation and build workflow. The original Harness compilers, Typert generation and bundler produce the updated package. No plugin runtime, package format, loader, evaluator or permission mechanism changes.

The source `.rove-sdk/release.json` identifies SDK-owned archives. The updater replaces those archives, removes obsolete SDK overrides and installs the selected SDK's verified archive set. Custom files under `.rove-sdk` remain, and an incoming archive that would overwrite an unowned file requires author repair. Current dev.8 source permits an existing `.rove-sdk/LICENSE` only when it is byte-identical to the selected verified license; an altered license still requires review before any destination is created. Invalid ownership metadata is refused before creating the copy.

SDK dependency declarations, including published peer dependencies, align with exact versions in the selected release. Dependencies and overrides outside the SDK remain author-owned. A declared dependency removed from the SDK, an author package shadowing an SDK package or a workspace replacement for an SDK dependency requires review. pnpm remains responsible for dependency resolution; an installation failure retains the working copy and report.

Host/Client implementation source, CSS, assets, Cordis YAML, scripts and build configuration retain their bytes except for the documented manifest edits. The supported layouts are `packages/<group>/<package>`, flat `packages/<package>`, `apps/<package>` and `vendor/<package>`. Existing package `lib`/`dist` directories are omitted and rebuilt. Git data, dependency trees and TypeScript incremental caches are not copied. Ordinary source links and special files require repair rather than following them into the destination. Custom compiler output paths and custom build scripts retain their author's responsibilities.

The report records the previous and selected SDKs, omitted files, dependency edits, changed manifests and lockfile, and the last operation phase. Successful command execution records `built`; it establishes compilation, not complete runtime compatibility. A failed install or build leaves the original unchanged and the new copy available for repair with ordinary pnpm commands. A manual retry does not rewrite the earlier command's report.

## Required evidence

- Create and build an edited author workspace through an independently installed initializer, including a retained earlier SDK archive where available.
- Upgrade through the actual distributed command, preserve the original tree and custom source/assets/dependencies, and remove recorded obsolete SDK archives and stale conventional build output.
- Exercise destination refusal, source-link refusal, invalid SDK metadata, removed SDK dependencies, unowned-file conflicts, cancellation and installation/build failures followed by repair.
- Remove the initializer and original workspace, relocate the result, install its frozen lockfile offline, build and export an ordinary plugin archive.
- Install the upgraded package in the qualified managed application and verify real Host/Client interaction, live API discovery/composition, reload and removal.
- Retain original creation, corruption refusal, cancellation, legacy migration and source-authoring regressions, and verify unchanged imported/runtime artifacts.

## Current evidence

All six initializer tests pass, including the original import/YAML migration cases and new dependency/metadata checks. The standalone integration passes creation, checksum/template validation, corruption refusal, original cancellation, legacy migration, upgrade, unowned archive refusal, upgrade cancellation, failed install/build repair, source preservation, relocation, frozen offline installation and package export. The final run consumes the exact retained SDK archive through `ROVE_TEST_SDK_ARCHIVE` rather than repacking it during the test.

The source Electron authoring journey passes original Host/Client watching, CSS reload, reflected API changes, failure repair, dependency reactivation, terminal retention, export and installed-package execution. The managed desktop journey migrates the legacy source fixture, upgrades its canonical workspace, removes the original author/initializer, then installs, interacts with, discovers, composes, reloads and removes the exported package through the original desktop manager. This is a managed-profile Host workflow launched by the source native entry, not an independently installed native-entry qualification. Source and managed screenshots have been reviewed.

An earlier source regression requested the development event route while native startup was still pending and observed HTTP 503 instead of the expected ordinary-mode 404. It now waits for the existing native startup owner before checking the route. The changed Electron test roots compile with zero diagnostics after filtering undefined environment entries for Playwright. No application behavior was changed for these test observations.

At this SDK-only checkpoint, all 4,986 imported Harness files remained unchanged. The prepared application matched all 5,421 non-manifest files and 230 normalized manifests, with the renderer-recovery seed. That milestone did not claim a new application build, application version upgrade, full repository suite or hosted CI run. Its evidence remains in `.artifacts/sdk-upgrade/checkpoint.json`; the subsequent release checkpoint records the current application and SDK.

## Local archive and remaining scope

The initial qualified archive is `.artifacts/sdk-upgrade/release/rove-create-plugin-0.1.0-alpha.2.tgz`, with a sibling `.sha256` file. Its SHA-256 is `3980fd263cc90ae1f7fef6c103e9c1946d5496d781d7e2fdaf19742353c01171`. The archive contains 106 SDK packages and 127 verified template files; its initializer sources, copied configuration migration and README matched the checkout at that checkpoint. [Versioned release upgrades](107-versioned-release-upgrades.md) records the newer `alpha.3` archive and its actual earlier-version qualification.

The retained predecessor archive has SHA-256 `4f0913a9462b15cefeabb638b64049a2dab61712529caf6bc915dd5b1ca24e4f`. Both archives use the local development version `0.1.0-alpha.2`; the workflow proves an explicit update from an earlier SDK build, not a public cross-version release rollout. Version-changing dependency rules also have focused coverage. The obsolete-archive case uses an explicit ownership fixture, not a claim about a published predecessor package.

The complete author workflow qualifies the grouped starter layout on Linux. Broader custom layouts and compiler configurations, arbitrary source/API migration, other upstream versions, public SDK distribution, automatic update discovery, hosted CI and macOS/Windows remain open. Local versioned application/SDK upgrades are subsequently qualified in the linked release checkpoint; broader historical versions remain unqualified. The original installer and its transactions continue to own application upgrades. These limits preserve the wider [product completion plan](09-product-completion.md).

## License-bearing SDK upgrade correction

The dev.8 independent SDK journey reproduced a product failure when upgrading an author project created by that same SDK: `.rove-sdk/LICENSE` was shipped but absent from archive ownership metadata, so the updater refused its own license as an unowned collision. Earlier alpha.9-to-dev.7 qualification did not expose this because alpha.9 did not ship that file. The minimal correction allows only an exact match to the verified incoming license; all other collisions retain the original refusal. The expanded independent journey checks changed-license preservation and destination absence before continuing the original copy/build/recovery workflow. Six initializer unit cases pass. The corrected archive passes the complete independent creation, same-version upgrade, cancellation, migration, build-failure recovery, relocation and export journey in 81.8 seconds, including altered-license preservation. Actual dev.7-to-dev.8 author upgrade also passes in 85.9 seconds against the original retained license-bearing predecessor. [Matching delivery](144-powershell-sdk-delivery.md) remains required. Original archives, affected sources, failure fixture and logs remain under `.artifacts/powershell-visible-terminal/`. This correction does not alter Harness runtime or installation mechanisms.
