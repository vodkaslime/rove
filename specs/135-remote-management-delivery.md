# Remote management desktop and SDK delivery

**Status:** In progress on `0.1.0-alpha.10-dev.4`. Source, runtime and author SDK versions agree. The qualified alpha.9 default, preceding remote Host packages and all earlier evidence remain retained. This milestone delivers [remote plugin management](132-remote-plugin-management.md), [startup repair](133-remote-plugin-recovery.md) and [remote core configuration](134-remote-core-configuration.md) through the existing desktop packaging and release qualification workflow.

Subsequent source work on [native management closure](136-remote-management-closure.md) reproduces and corrects a manager that outlives its remote workspace. Its isolated builds do not change this milestone's application/SDK archives. The retained qualifier used the preceding command and tests; its result cannot qualify the correction or establish readiness to promote those later bytes.

## Required outcome

An independently installed portable application or AppImage must expose the same remote package/configuration workflow as the source desktop. It uses its own matching Host archive, even when a stale development override exists. Users can install, replace, remove and repair remote plugins, edit core configuration, retain drafts across SSH reconnection and recover a stopped Host. Separate local work remains usable.

The standalone SDK must match the application and create/build an independent author project. The existing SDK upgrader must retain source and dependencies from the selected previous SDK. The original desktop release transaction must retain previous application work through candidate rejection and a repaired version upgrade.

The original remote Host upgrade workflow must also exercise a preceding Host version: candidate-check rejection, activation rollback, retained user source/assets/modules and successful retry. A remote Host fixture supplies the predecessor's own bundled Node and private original installer; the target archive comes from the completed desktop package.

## Maintained qualification

Source entry tests and the new packaged entry call shared native remote-management scenarios. Packaged tests relocate the complete portable application or actual AppImage and inspect its native version/resource selection. Their application environment deliberately supplies an unusable development Host override, then requires the native package resource to win.

The complete release qualifier includes the remote package and core-configuration scenarios in source, portable and AppImage stages, alongside original SSH project preparation and existing local/upgrade workflows. Source additionally retains the first-connection repair ownership case. Each Electron stage has a separate output directory so later stages cannot overwrite its traces, failure context or reviewed screenshots.

`--previous-remote-host <retained-Host-package>` runs the original actual-SSH versioned upgrade case against the candidate's bundled Host. Its report goes into the qualification evidence directory. The option identifies a retained prepared Host package with its original `payload`; a preceding desktop release without remote Host support cannot substitute for it. The qualifier records whether this predecessor was supplied, separately from the desktop and SDK predecessor.

Remote manager empty-state copy names the selected Host, and busy-operation feedback includes core configuration. The original plugin execution, authorization, package transaction, Host ownership and updater algorithms remain unchanged.

## Recorded candidate qualification

The current prepared runtime and matching SDK are retained separately from the alpha.9 default. Build the configured Linux candidate into a new directory:

```sh
ROVE_DESKTOP_UPDATE_ORIGIN=https://updates.example.invalid \
  node scripts/package-desktop.mjs \
  .desktop-build/runtime-remote-management-alpha10-dev4 \
  .desktop-build/packaging-remote-management-alpha10-dev4
```

The origin is a local qualification fixture; this command does not publish an update service. The following invocation records the original Linux x64 qualifier against the finished package and matching SDK. The current qualifier additionally includes the subsequent closure scenario; new runs require candidate bytes containing that correction.

```sh
node scripts/qualify-release.mjs \
  .desktop-build/runtime-remote-management-alpha10-dev4 \
  .desktop-build/packaging-remote-management-alpha10-dev4 \
  .artifacts/remote-management-delivery/sdk/rove-create-plugin-0.1.0-alpha.10-dev.4.tgz \
  .artifacts/remote-management-delivery/qualification-first \
  --previous .artifacts/agent-sidebar-release/qualification-resize-corrected/release \
  --previous-tag v0.1.0-alpha.9 \
  --window-predecessor .desktop-build/packaging-agent-sidebar-update-release/rove-0.1.0-alpha.9-linux-x86_64.AppImage \
  --previous-remote-host .desktop-build/remote-host-core-alpha10-dev3-linux-x64
```

Use a fresh output directory for each attempt and retain failed runs. The desktop/SDK predecessor is the verified alpha.9 release. The remote predecessor is the separately retained dev.3 Host package, including its `payload/` directory and bundled Node; the compressed resource inside a desktop application cannot substitute for that predecessor. The optional window predecessor is an executable AppImage used by the actual two-window replacement journey.

The command stops on a failed stage and writes `qualification.json` alongside the staged release and per-stage evidence. A completed package or a passing subset is not a passing complete qualifier. Manual-download builds omit `ROVE_DESKTOP_UPDATE_ORIGIN` and require their own qualification without `--window-predecessor`.

## Evidence and remaining scope

Candidate build, runtime preparation, SDK and qualification evidence is collected under `.artifacts/remote-management-delivery/`. Prepared defaults must not be promoted based solely on focused tests or a successful package build. Exact archive contents and complete release qualification are required for the bytes being delivered.

The configured Linux candidate is built at `.desktop-build/packaging-remote-management-alpha10-dev4`. Its portable archive is 870,651,062 bytes and its AppImage is 898,348,977 bytes. The bundled Host archive is 376,804,036 bytes. `release.json` records their exact SHA-256 hashes; these are retained local artifacts, not public downloads.

The first complete attempt is retained at `qualification-first/`:

- Exact contents pass: 234 package manifests, 5,562 non-manifest built files, 257 seed files, 836 portable files and 716 remote Host archive files.
- The actual SSH predecessor journey passes dev.3-to-dev.4 candidate health rejection, activation rollback and repaired upgrade with retained source/assets/modules.
- The independent SDK creates and builds a portable author project and upgrades the supplied alpha.9 author workspace successfully.
- The source Electron stage passes 21 of 22 cases, including remote package installation/rejected replacement/startup repair/removal, first-connection repair ownership, SSH installation/cancellation, terminal directory/output behavior and local multiwindow recovery. The remote core case times out reopening the management window immediately after closing it. That failed complete attempt is not a qualified release; later stages did not run.

The failing test used the page's `bringToFront()` before invoking an application-menu action, while the action reads Electron's native focused window. The shared remote fixture now focuses the actual `BrowserWindow` and waits for its exact native identity; the core journey also requires the remote menu to be enabled. It does not change application focus policy, installation checks or deadlines. Native test types pass in `native-types-focus.log`. The corrected focused core journey passes in `focus-core-source.log`, including reopening, reconnecting, retained drafts, configuration conflicts, large escaped source, rejected candidates, stopped-Host repair and local shell continuity. Its final Settings, repaired editor and recovered workspace screenshots were reviewed. The package-management journey consumes the same helper; its updated entry still requires the complete rerun.

The complete rerun at `qualification-focus-corrected/` finishes with a failed final stage against the same application and SDK archives. Exact contents, the remote Host predecessor journey and independent SDK checks pass again. All 22 source, 20 independent managed-installation, 24 portable and 21 AppImage cases pass. Both single-window automatic replacement cases pass, as does the custom-profile two-window case. The default-profile two-window case times out after the original 180-second expectation while installing a plugin in the alpha.9 predecessor, before application replacement. The run therefore retains 90 passing desktop cases and one failure; it is not a qualified release. The failed fixture, error context and diagnostics are retained. The focused retry in `window-install-retry.log` passes the full default-profile two-window replacement journey in 5.0 minutes against the same artifacts and deadlines. Its retained plugin, terminal, draft and sidebar screenshots were inspected; additional sanitized package-progress capture is available for future failures. This passing supplement does not rewrite the failed complete qualifier. No application rebuild or default promotion follows from this test-only investigation.

The project homepage now introduces the terminal-first workflow, source setup, authoring and current release boundaries directly. Detailed operational instructions are retained in [the usage reference](../docs/usage.md), with links from [Getting started](../docs/getting-started.md). `.artifacts/documentation-onboarding/` retains the former README and verifies all 124 current documentation links/anchors and the preserved operational sections. The reference explicitly documents the existing single remote event connection, supported by the Host's HTTP 409 refusal and its maintained transport test. This documentation work does not change the packaged application or establish additional runtime qualification.

Broader native interruption/closure, remote permanent deletion, multiple independent clients, cross-target acquisition, public application/SDK distribution, real-model creation/repair quality and native macOS/Windows execution remain part of the full [product completion objective](09-product-completion.md). A qualified development release does not complete that objective.
