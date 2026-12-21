# Native profile restoration after AppImage updates

This historical checkpoint is superseded for default-runtime and release status by [PTC and accessibility release](113-ptc-accessibility-release.md). Its artifacts and evidence remain retained.

**Status:** Qualified locally on Linux x64. Actual `alpha.4` → `alpha.5` AppImage replacement/relaunch passes with default and custom native data directories, alongside source, managed/packaged release-recovery and standalone SDK qualification. The qualified `alpha.5` runtime is the prepared default; all predecessor artifacts remain retained. Public delivery and the full product goal remain open.

## Problem and behavior

The original AppImage updater restarts the executable without application arguments. A launch with `--user-data-dir` therefore previously restarted into the default native directory. Although the original custom directory remained on disk, the successor could open different model settings, plugin installations and browser drafts. The default-directory upgrade in [Actual AppImage release upgrades](109-appimage-release-upgrades.md) did not cover that case.

Rove already exports its resolved native settings file as `ROVE_SETTINGS_PATH`. The original updater inherits this environment and supplies `APPIMAGE_SILENT_INSTALL=true`. On Linux, the successor consumes that existing marker and restores both Electron `userData` and `sessionData` from the inherited native settings directory, before claiming its original single-instance lock or opening browser storage. It validates that the supplied native settings path is absolute and names `settings.json`.

An explicit `--user-data-dir` retains priority. An ordinary launch ignores inherited settings as a native-directory selection. Consuming the update marker prevents unrelated later child launches from inheriting restart intent. Missing settings information retains ordinary startup behavior. No new environment protocol, profile store, installer, update coordinator, plugin evaluator or permission system is added. The original Harness and Electron updater implementations remain unchanged.

## Required evidence

`tests/update-profile-desktop.spec.ts` first saves a native model selection, conversation draft and browser-storage value in a directory containing spaces and Unicode. It restarts without a directory argument using the existing inherited update inputs, then verifies exact profile/browser ownership, retained work, the consumed marker and single-instance refusal of another launch for that profile. Separate explicit and ordinary launches must retain their selection rules and leave the original settings bytes unchanged. The original failure is retained under `.artifacts/update-profile/source-before.log`.

`tests/appimage-upgrade-packaged.spec.ts` now covers both default and custom directories. The custom journey starts the actual retained `alpha.4` predecessor with `--user-data-dir`, then leaves the original updater's empty argument list and inherited environment intact while installing `alpha.5`. The observation records the inherited native settings path and updater marker without adding either value. The automatically launched successor must retain usable saved/installed modules, model selection, canonical history, layout/output and exact unsent attachment bytes; the unrelated default native settings must remain unchanged.

The source update transport and failure scenarios, managed and packaged versioned-release recovery, exact standalone SDK upgrade, build/type checks, import/API/shell gates and artifact integrity checks remain required. Electron suites run sequentially. Packaging must complete before either archive is inspected or executed.

## Candidate artifacts

- Runtime: `.desktop-build/runtime-update-profile`.
- Linux AppImage, portable archive and update metadata: `.desktop-build/packaging-update-profile`.
- Standalone SDK: `.artifacts/update-profile/sdk/rove-create-plugin-0.1.0-alpha.5.tgz`.
- Qualification records: `.artifacts/update-profile`.

The actual predecessor remains `.desktop-build/packaging-appimage-upgrade`, with its matching `alpha.4` SDK under `.artifacts/appimage-upgrade/sdk`. Previous artifacts are retained, and the application version advances to preserve the original same-version installed-profile reuse policy.

The candidate seed SHA-256 is `a1e0e6f2a2afa18c0e3250b90c7117371920e88fd948673a0a4434f6e244bd17`. The 230 normalized package manifests, 5,429 non-manifest files and 253 prepared/packaged seed files match current build contents. All 801 portable-archive files and permissions match the unpacked application, and both generated release checksums pass. The AppImage SHA-256 is `9854284eb14f98fe05dd929e5a0a5512c47bdce2a677ab2a360e6d326231421a`.

The exact final SDK archive passes independent creation, `alpha.4` → `alpha.5` upgrade, relocation, build and export. Its 106 packages, 127-file template inventory, initializer source and documentation match their recorded contents. Its SHA-256 is `ca1a4075e44675717a38c0686a1560fdc5ad7242802172b328ead53375cc1273`. Build, frozen install, desktop/changed-test compilation and API/import/shell gates pass. All 4,995 imported Harness files remain unchanged.

Select the completed predecessor and candidate for actual replacement:

```sh
ROVE_TEST_PREVIOUS_APPIMAGE="$PWD/.desktop-build/packaging-appimage-upgrade/rove-0.1.0-alpha.4-linux-x86_64.AppImage" \
ROVE_TEST_APPIMAGE="$PWD/.desktop-build/packaging-update-profile/rove-0.1.0-alpha.5-linux-x86_64.AppImage" \
ROVE_TEST_APPIMAGE_UPGRADE_ARTIFACTS="$PWD/.artifacts/update-profile" \
pnpm exec playwright test --config tests/packaged.config.ts tests/appimage-upgrade-packaged.spec.ts
```

The test uses real generated channel metadata and executable bytes over local HTTPS. It records the unmodified inherited restart inputs and retains real installation/launch, adding only debugger observation arguments. As in the earlier AppImage checkpoint, the server refuses multipart ranges and exercises the original full-download fallback; successful differential downloading and a public update service are not claimed.

## Qualification and promotion

Four source, one managed and four packaged Electron scenarios pass. Both actual AppImage journeys retain usable user/plugin work and exact draft submission without restoration-only model traffic. Managed and packaged release journeys reject an incompatible candidate, reopen the predecessor, complete a repaired upgrade and permit later plugin removal. The packaged updater also rejects corrupted downloads and recovers after an emitted installer failure. Source and packaged screenshots were reviewed. This is focused Linux qualification, not a full repository or platform-matrix run.

The prepared default `.desktop-build/runtime` matches the qualified candidate across all 819 entries, including 708 files and their modes. Its seed SHA-256 is the candidate hash above. The previous `alpha.3` default is retained at `.desktop-build/runtime-before-update-profile`, with seed SHA-256 `9e8e62838d58d8e23a54191204866093f3fac82d7e986d7ad5d00d98750770cd`. The `alpha.4` runtime, packages and SDK remain at the earlier checkpoint's paths. `.artifacts/update-profile/checkpoint.json` records evidence, the reproduced original defect and the verified promotion.

## Remaining scope

This restoration concerns native profile selection during Linux AppImage updates. It does not preserve live terminal processes or arbitrary plugin execution state across Host shutdown. The packaged feed remains the deliberately unresolvable `https://updates.example.invalid/rove/desktop/linux-x64/`; no release is published. Public hosting/signing, hosted CI, broader third-party/version/platform qualification, real-model authoring quality and the remaining [product requirements](09-product-completion.md) remain open.
