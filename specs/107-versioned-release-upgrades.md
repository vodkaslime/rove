# Upgrade installed applications across release versions

**Status:** Qualified locally on Linux x64 for the actual `0.1.0-alpha.2` → `0.1.0-alpha.3` application and SDK upgrade. These artifacts remain retained; [Native profile restoration](110-update-profile-restoration.md) records the newer `alpha.5` prepared default. The full product completion plan stays active.

## Release and user workflow

The application, CLI, Rove-owned packages and SDK initializer advance to `0.1.0-alpha.3`; imported Harness packages retain their pinned versions and implementations. Starting the new application against an existing `alpha.2` profile invokes Harness's original release transaction. Its private package store, exact plugin versions, staging, candidate Host check, activation journal and recovery remain authoritative.

An upgrade retains saved model routes, selected conversations and canonical history, editable Agent presets, module source/startup choices, installed plugins and their locally retained archives, profile sources/assets, saved terminal layout/output and durable text/file/image/terminal drafts. Restoration must not resubmit a message or replay a command. Application exit still ends terminal processes; saved layouts start fresh shells.

A failed candidate must leave the previous installation usable. The original application can reopen it, and a repaired profile can retry the new release. A successful upgrade subsequently reuses the new installed version. This workflow does not promise downgrade after successful migration, permanent process continuity or arbitrary plugin/API compatibility.

## Scope and ownership

Use actual earlier packaged artifacts to create the predecessor state. Keep the previous runtime and application immutable while preparing a separate candidate. Do not synthesize a release by changing the installed version marker, bypass candidate checks or replace the original package manager. Failure qualification uses a real local plugin that activates in the predecessor and rejects the candidate Host until its source is repaired.

The selected SDK archive also upgrades a real `alpha.2` author workspace to `alpha.3` through the existing explicit copy-and-build command. Exported plugin package versions remain author-owned; upgrading the SDK does not publish them or invent their application compatibility ranges.

## Required evidence

- Build and prepare coherent `alpha.3` application/SDK artifacts while retaining the qualified `alpha.2` runtime and packaged executable.
- Create real user state through the old packaged application, install a local plugin archive, remove the original archive and verify its retained copy is used on upgrade.
- Reject a real incompatible candidate Host, verify unchanged old profile metadata/source, reopen the old application, then repair and upgrade successfully.
- Verify exact saved routes, history, custom preset source, project and installed modules, profile assets, terminal layout/output and attachment draft bytes without restoration-only model requests.
- Reopen from the independently installed new native entry and from the new packaged application; retain package update/removal and shutdown behavior.
- Exercise current source/managed regressions and packaged startup/recovery, compare prepared and packaged files, verify AppImage and portable archives, and inspect rendered results before promoting the candidate.
- Upgrade the retained `alpha.2` SDK through the actual `alpha.3` initializer and verify the complete independent author workflow.

## Qualification and retained artifacts

The shared release journey passes with both the candidate managed profile and the actual packaged application. Each starts from the retained `alpha.2` packaged binary, rejects the incompatible local plugin, verifies unchanged predecessor metadata/source/archive bytes, reopens the old application, repairs the source and upgrades successfully. The managed journey then reopens the independently installed native entry. Both journeys retain saved routes, canonical history, edited presets, saved module source/startup choices, the exact earlier plugin archive, profile assets, terminal layout/output and text/image/file/terminal drafts. Restored drafts reach the real model transport with exact bytes; both modules remain interactive and the installed package can subsequently be removed.

Across each complete journey, all model traffic consists of the three explicit user submissions. The fixture counts requests with and without tools, including any auxiliary model traffic. Restoration and repeated application startup produce no extra request. This verifies integration with a deterministic local provider, not real-model creation quality.

Qualification includes three distinct source Electron scenarios, four managed-profile scenarios and seven packaged scenarios across focused runs. These retain dynamic plugin versions/saving, initial-document recovery, local archive replacement/reinstallation, original npm transactions, unchanged published Harness plugins, packaged relocation, legacy data navigation, renderer recovery and actual AppImage startup. Nine profile/archive unit tests, all 33 existing CLI tests against the upgraded installation with packaged Node, the production build, desktop/changed-test compilation and API/import/shell gates pass. Both the generated and exact retained `alpha.3` SDK archives pass the actual cross-version independent-author workflow.

All 4,986 imported Harness files remain unchanged. Prepared, packaged and promoted inventories match 230 normalized package manifests and all 5,421 non-manifest files. All 800 portable-archive files and permissions match the unpacked application, and both release archive checksums pass. This milestone does not claim a new upstream compilation, a full repository test run, hosted CI or other-platform qualification. Initial fixture failures, final checks and artifact hashes are recorded in `.artifacts/release-upgrade/checkpoint.json`.

At this checkpoint the prepared default matched `.desktop-build/runtime-release-upgrade`, with seed SHA-256 `9e8e62838d58d8e23a54191204866093f3fac82d7e986d7ad5d00d98750770cd`. That `alpha.3` default is now retained at `.desktop-build/runtime-before-update-profile`. The earlier `alpha.2` default remains at `.desktop-build/runtime-before-release-upgrade`, with seed SHA-256 `bb9f52eefdc6afd52aaf5fc86ce2d5b7993f5ed527f91ce9fb9b7772f64c76f0`.

Matching local application artifacts are under `.desktop-build/packaging-release-upgrade/`: `linux-unpacked/rove`, `rove-0.1.0-alpha.3-linux-x86_64.AppImage`, `rove-0.1.0-alpha.3-linux-x64.tar.gz`, `release.json` and `SHA256SUMS`. The predecessor binary stays under `.desktop-build/packaging-renderer-recovery/`.

## Remaining product scope

Public downloads, signatures, hosted CI, automatic application update delivery, broader historical/plugin versions, macOS/Windows, real-model creation/repair quality and the other [product requirements](09-product-completion.md) remain open. A local versioned candidate is not a public release.

## Repeat the release journey

Build and prepare the candidate separately. `ROVE_TEST_PREVIOUS_EXECUTABLE` must point to a retained, actual packaged predecessor whose application version differs from the current source. For the installed-profile journey, `ROVE_TEST_RUNTIME` must identify the candidate seed with the current application version:

```sh
ROVE_TEST_PREVIOUS_EXECUTABLE=/absolute/path/previous/linux-unpacked/rove \
ROVE_TEST_RUNTIME=/absolute/path/candidate-runtime \
pnpm exec playwright test --config tests/managed.config.ts tests/release-upgrade-managed.spec.ts
```

After packaging completes, use `ROVE_TEST_EXECUTABLE` to select the new packaged binary and run `tests/release-upgrade-packaged.spec.ts` with `tests/packaged.config.ts`. The shared scenario creates the predecessor's state, exports and installs a package through its native APIs, removes the received archive, rejects a real candidate Host, reopens the predecessor, repairs local source and upgrades. It then reopens the new application, submits the retained draft, interacts with both modules and removes the installed package. No installed version marker or package archive is rewritten to manufacture an upgrade.

Both versions keep the original npm registry origin. pnpm's offline metadata belongs to that origin; redirecting only the candidate to a fixture registry would test a cache mismatch. Registry policy, core overrides, staged installation and Host checks remain unchanged. The retained module archive still declares its original exact `alpha.2` runtime peer; the original core override policy selects `alpha.3`. Passing this concrete package's interaction does not establish compatibility for other old packages or API changes.

The retained SDK predecessor is `.artifacts/sdk-upgrade/release/rove-create-plugin-0.1.0-alpha.2.tgz`. The new archive is `.artifacts/release-upgrade/sdk/rove-create-plugin-0.1.0-alpha.3.tgz`, with SHA-256 `8e4e1d6d13902154416c8d0fa44701143dba9fc3c217c35eda43f3aed01d42d1`. The actual cross-version independent-author workflow passes against this exact archive. Its 106 SDK packages, 127 template files and initializer sources match their recorded inventory. Application qualification and promotion remain separately recorded in `.artifacts/release-upgrade/checkpoint.json`.
