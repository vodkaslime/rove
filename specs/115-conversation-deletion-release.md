# Conversation deletion release

This retained alpha.7 checkpoint is superseded as the prepared default by [Workspace windows release](120-workspace-windows-release.md). Its archives and evidence remain unchanged; the alpha.7 runtime is retained at `.desktop-build/runtime-before-workspace-windows-release`.

## User outcome

The `0.1.0-alpha.7` candidate delivers [conversation deletion](114-conversation-deletion.md) to existing `alpha.6` installations. Users can remove a previous-version conversation and its dependent children after reviewing the native confirmation, retain independent work and recover interrupted cleanup. Saved modules, retained conversations and unrelated drafts must remain usable after upgrading and deleting.

The original Harness release transaction, updater, plugin runners, authorization and lifecycle retain ownership. This release adds no execution or isolation mechanism.

## Required delivery evidence

- Run the complete deletion workflow from the actual AppImage and an extracted portable archive, including cancellation, busy refusal, retained branches/drafts, restart and committed cleanup recovery.
- Upgrade real `alpha.6` profiles through the managed runtime and packaged application. Reject an incompatible candidate without damaging its predecessor, repair it, retain existing user/plugin state, then delete a conversation created by the predecessor.
- Replace and automatically relaunch the actual AppImage through the original updater with default and custom native data directories. After ordinary reopening, delete a predecessor conversation and verify retained work after another restart.
- Retain the earlier PTC, accessibility and working-directory checks. Verify deletion does not submit additional model work.
- Pack the matching standalone SDK and upgrade an edited `alpha.6` author workspace with that exact archive.
- Check source manifests and packed files, prepared/packaged seeds, portable contents/modes and archive checksums. Inspect affected rendered workflows.

## Linux qualification

The application and SDK versions are `0.1.0-alpha.7`. Source and independently installed deletion workflows pass, as do actual AppImage and extracted-portable deletion workflows. The managed `alpha.6` upgrade passes incompatible-candidate rejection, predecessor recovery, repaired upgrade, retained module/archive/draft state and deletion of a predecessor conversation followed by restart. Its existing PTC, accessibility and shell-directory checks also pass. The exact SDK archive passes the independent author workflow, including upgrade from the retained `alpha.6` SDK.

Production build, desktop types, affected test types and API/import/shell gates pass. Both retained independent upstream builds reproduce all 5,021 import records; only the generated plugin-build package version differs from the preceding source checkpoint. The 232-package candidate matches 5,468 packed non-manifest files and 255 seed inventory entries. The complete 803-file portable archive, file modes, links and both artifact checksums pass comparison. No new upstream compilation is claimed.

The extracted portable application also passes the complete versioned upgrade journey and damaged-download/emitted-installer recovery. Actual AppImage replacement and automatic relaunch pass with both default and custom native directories, including spaces and non-ASCII characters. Each journey ordinarily reopens the successor, deletes the predecessor conversation, reopens again and verifies retained selection, draft text and usable saved modules. Exact installed plugin archives remain unchanged. The managed/portable journeys each record seven model requests; the AppImage journeys each record six, with no additional requests caused by deletion or reopening.

One source, two managed and six packaged Electron scenarios pass across focused sequential runs. Native confirmation responses are mocked while exact options and the underlying data operations are checked. The update journeys use a local HTTPS feed, original integrity verification, actual executable replacement and automatic relaunch; their debugger instrumentation is recorded in the result files. These fixtures qualify integration behavior without measuring live-model creation or repair quality. Source, installed, portable and AppImage screenshots were reviewed.

The qualified candidate is the prepared default at `.desktop-build/runtime`. All 821 promoted entries match the candidate, including file bytes and modes. Its previous `alpha.6` default remains at `.desktop-build/runtime-before-deletion-release`; every prior artifact is retained. No public release is claimed. Evidence and the authoritative checkpoint are under `.artifacts/conversation-deletion-release/`.

The initial upgrade fixture attempted to edit a draft before configuring a model. The fixture now selects its local model before creating the predecessor draft; the corrected complete managed journey passes. The original update-origin validator also rejected an initial packaging command containing a URL path; packaging uses an HTTPS origin. An early portable comparison ran while compression was still writing and reported truncated data; only the completed-archive comparison qualifies the artifact.

## Retained artifacts

| Artifact | Path or SHA-256 |
| --- | --- |
| Prepared candidate | `.desktop-build/runtime-conversation-deletion-release` |
| Seed inventory | `7cf22cb89431b6202fc57c05d209298e71537fd2ad4bf820528566abffbb2bbc` |
| Packaged output | `.desktop-build/packaging-conversation-deletion-release` |
| AppImage | `rove-0.1.0-alpha.7-linux-x86_64.AppImage` — `7b015773704294d3daa5823100758cd428eb93f0f2105c104c46316e7ac7fb0f` |
| Portable archive | `rove-0.1.0-alpha.7-linux-x64.tar.gz` — `bad86973d44a27ce46237dc3c25a11804825bd18a6861e3f1d2d4044f7eb09b7` |
| SDK | `.artifacts/conversation-deletion-release/sdk/rove-create-plugin-0.1.0-alpha.7.tgz` — `6749d1f4076f8ea5b7f1bef6454ff4fc70887e0aafd004b2362efff5bd905a11` |

The SDK contains 106 matching packages and 127 verified template files. Both application archives have checked `SHA256SUMS` entries. The builds use the explicit qualification origin `https://updates.example.invalid`; it is not a public update service. The original [packaging](92-linux-desktop-packaging.md) and [SDK distribution](61-plugin-sdk-distribution.md) commands accept these output directories. Full logs, failure evidence, result receipts and comparison scripts remain beside the checkpoint.

## Remaining product work

Public application/SDK hosting, signing, hosted CI, broader compatibility/platform qualification, real-model quality and the remaining [product requirements](09-product-completion.md) stay open.
