# Desktop update delivery

**Status:** Local update coordination, HTTPS download integrity and failed-installer recovery are qualified in source, managed-profile and unpacked packaged Linux x64 workflows. Subsequent [AppImage release upgrades](109-appimage-release-upgrades.md) and [native profile restoration](110-update-profile-restoration.md) qualify actual replacement/relaunch through `alpha.5`, including default and custom native directories. The latter records the current prepared default. Public delivery remains open; no release is published.

## User workflow

The Rove menu exposes **Check for Updates…**. An update-enabled application also checks ten seconds after startup. An available release uses Harness's original native confirmation, download and installer handoff. Downloads show an indeterminate native progress indicator and a **Downloading Update…** menu label. Declining keeps the current application running. Repeated checks share one operation and confirmation.

Source builds and packages without an update feed explain manual installation instead of claiming to be current. Linux portable applications explain that automatic replacement requires launching the AppImage. No default Rove release server is assumed.

Installing requires idle Agent execution and no concurrent native startup, workspace import or package transaction. The application checks again after downloading: a task started while waiting prevents restart without cancelling that task. Package transactions cannot begin during an admitted update prompt. Ordinary terminal and Agent use remain available during download.

Before installer handoff, the original Client drains its draft writes and releases its contexts, the original Host stops its processes, and admitted native model writes settle. Native settings stay available until the installer actually requests application exit; their owner then drains before exit. An installer error emitted after Host shutdown restores the existing application Host and reloads the interface. Its terminals are new shells; durable history and drafts remain. Check and download failures occur before shutdown and retain the original live terminals.

## Original owners

`scripts/import-harness-desktop.mjs` imports the original `DesktopUpdateCoordinator` without algorithm changes and extracts the original native update prompt into a callable function. The imported HTTPS-origin validator supplies Rove's explicit generic-provider URL. Their sources and emitted artifacts are recorded in the import manifest. The existing 4,986 imported files remain unchanged, and nine update-related files are added.

`electron-updater` retains version comparison, channel selection, metadata parsing, download integrity, artifact caching and platform installation. Electron Builder creates its update configuration and metadata. The original `applyRelease` transaction still reconciles the next application's matching seed and user plugin profile on startup. Rove adds native presentation, existing-operation checks and application-owned shutdown/recovery; it does not add an installer, plugin runtime or alternative package policy.

An observed failure matters at the handoff: `electron-updater` can emit an installation error and return normally from `quitAndInstall`. Rove observes that event while the original coordinator installs, reports failure through the original prompt and restores its Host. The native settings owner is disposed only when the installer actually asks to quit, so failed handoff can retain the same application services.

## Release configuration

Set an explicit HTTPS origin when packaging a prepared candidate:

```sh
ROVE_DESKTOP_UPDATE_ORIGIN=https://updates.example.org \
  pnpm desktop:package .desktop-build/runtime-candidate .desktop-build/release-candidate
```

This embeds the generic feed at `https://updates.example.org/rove/desktop/linux-x64/` or `linux-arm64/`, according to the build target. The origin cannot contain credentials, a path, query or fragment. Omitting the setting produces a build without automatic update configuration. `release.json` records the selected feed. Packaging keeps `--publish never`; it does not upload metadata or artifacts.

Publish the matching Electron Builder channel metadata and immutable AppImage artifacts only after complete release qualification. The feed's SHA-512 hashes verify downloaded bytes; they do not establish publisher signing. Production hosting, signing policy and hosted CI remain required before announcing public update delivery. The subsequent AppImage checkpoint records actual versioned replacement/relaunch and its profile-path limits. The current application version must advance for an already-installed profile to consume changed first-party packages; the original same-version reuse policy remains unchanged.

## Evidence and remaining work

`tests/desktop-updates-scenarios.ts` exercises the actual application, original coordinator and prompt with a controlled external updater boundary. It verifies unavailable-build copy, duplicate checks, unavailable feeds, current-version feedback, declined updates, failed downloads, an Agent started during download, emitted installer errors, Host restoration, draft/history reopening, process cleanup and successful quit ownership. The fixture does not replace an application executable.

`tests/desktop-update-feed-desktop.spec.ts` uses the actual original AppImage updater and a local HTTPS server. It verifies unavailable metadata, an unchanged version, damaged download refusal, retry, exact downloaded bytes and shutdown-before-installer ordering. Only final executable replacement is observed through a fixture; the downloaded test artifact is never executed. Its temporary certificate is trusted only in the test's updater partition, and production trust behavior is unchanged.

`tests/desktop-updates-packaged.spec.ts` launches the actual packaged executable with Chromium sandboxing. It redirects the original updater to a local HTTPS fixture and verifies portable-build guidance, damaged-download refusal before Host shutdown, exact draft retention, emitted installer failure and usable application recovery. Only the final installer is replaced by an emitted failure; no fixture executable is installed or run.

Six distinct source Electron scenarios, three managed-profile scenarios and one packaged scenario pass across focused runs. They include the affected model-write shutdown, initial renderer recovery and package-download failure workflows. Two packaging unit cases, production build, desktop/test compilation and API/import/shell gates pass. All 4,986 existing imports are unchanged; nine additions bring the checked inventory to 4,995. The prepared and packaged candidate retains 230 matching normalized package manifests and 5,429 matching non-manifest files, including pnpm's inherited root licenses. Source, installed and packaged screenshots were reviewed.

The candidate is `.desktop-build/runtime-desktop-updates`, with seed SHA-256 `6c6ef7f7e1f35ab0431876c351d268dac586d62ae18720e80476f6f092419fa7`. Its unpacked package is `.desktop-build/packaging-desktop-updates/linux-unpacked/rove`; its intentionally unresolvable test feed is `https://updates.example.invalid/rove/desktop/linux-x64/`. The selected feed is recorded in `release.json` and the packaged `app-update.yml`. This candidate retains version `alpha.3` and is tested with fresh profiles; it is not promoted over the earlier qualified default and does not claim a same-version profile upgrade. No AppImage or portable archive was built at this checkpoint.

`.artifacts/desktop-updates/checkpoint.json` retains this initial qualification, source hashes, fixture failures and the reproduced handoff defect. The later [actual AppImage checkpoint](109-appimage-release-upgrades.md) and [native profile restoration](110-update-profile-restoration.md) record real executable replacement/relaunch with default/custom directories and versioned local artifacts. Public release infrastructure, signing, broader platforms and all other [product requirements](09-product-completion.md) remain open.
