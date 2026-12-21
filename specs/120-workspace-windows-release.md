# Workspace windows release

## User outcome

Release `0.1.0-alpha.8` delivers concurrent native workspace windows to existing `alpha.7` users. Conversations, saved modules, installed plugin archives, model routes, presets, drafts and terminal layouts must remain usable after upgrading. Developers can then open independent projects, restart the application and recover their complete window set.

The original Harness updater, release transaction, plugin runners, authorization and lifecycle retain ownership. The locally qualified `alpha.8` runtime is the prepared default; its `alpha.7` predecessor remains retained.

A later manual-download qualification run reproduced a wrong-directory shell restart in this same runtime. [Terminal directory restoration](76-terminal-directory-restoration.md#exec-transition-correction-in-progress) records the finding and the additional source correction. The passing configured release evidence below remains historical evidence for that run; corrected application and release qualification are still required.

## Predecessors and qualification

The qualified `alpha.7` default predates native multiwindow support. Its actual application/SDK upgrade verifies migration of released user work and use of multiple windows after upgrading. It cannot establish that two live predecessor windows survived automatic replacement.

A separate retained `alpha.7` multiwindow development seed supplies that additional case. It is repackaged with the existing qualification-only update origin, then upgraded through the original AppImage replacement and automatic spawn. Its provenance and artifact identity must remain separate from the qualified default. Neither qualification build represents a public update service.

Required evidence:

- Build and prepare the versioned application and matching standalone SDK, retaining all predecessor artifacts and the current default.
- Qualify source, installed, extracted-portable and actual AppImage multiwindow restoration, including the original updater's inherited project/Session selection.
- Upgrade the qualified `alpha.7` application through managed and portable carriers, including incompatible-candidate refusal, predecessor recovery, author repair and retained user/plugin state.
- Replace and automatically relaunch the actual AppImage from the qualified default with default and custom native data directories. Create a second project after upgrading and retain both projects through deletion/restart and ordinary reopening.
- Separately replace and relaunch from the multiwindow development predecessor with two live windows. Recover both projects, Sessions, drafts, saved modules and layouts; prove both old shells terminate and the successor's shells work in their correct directories.
- Upgrade an edited author workspace using the exact retained `alpha.7` SDK and exact new SDK archive.
- Check application/SDK identities, imported provenance, prepared/packaged seeds, archive contents and checksums, and inspect the affected rendered interfaces.
- Execute the expanded release qualifier. Preserve prior cold-install/candidate-startup timing failures until new evidence resolves them; focused runs alone do not qualify the complete command.

## Linux qualification

The complete expanded release command passes for `0.1.0-alpha.8`, using the exact packaged application and matching SDK. All eight stages pass: content verification, SDK, source, independent installation, extracted portable, actual AppImage, released-predecessor AppImage upgrade and multiwindow-development-predecessor AppImage upgrade. The Electron stages contain 13 source, 16 installed, 16 portable, 13 AppImage and four actual replacement/relaunch cases: 62 passing cases in total. This is local Linux qualification with deterministic model fixtures, not public delivery or live-model quality evidence.

The updater-environment regression first reproduced a single restored window instead of the saved pair. Startup now discards inherited project/Session selection only when consuming the original AppImage updater marker. Ordinary explicit project launches retain their existing behavior. The fixed desktop build, desktop/release types and API/import/shell gates pass, including all 5,035 recorded Harness files. The original updater and plugin execution, authorization and lifecycle implementations remain unchanged.

The exact SDK passes independent creation, relocation, build, failure/recovery and author-workspace upgrade from the retained alpha.7 archive. Managed and portable upgrades pass actual candidate refusal, predecessor recovery, repaired upgrade and retained model routes, conversations, edited presets, module source, installed archives, layouts/output and attachment drafts. They then create a second project and retain both projects through deletion/restart and ordinary reopening. PTC, accessibility and shell-directory checks remain covered after upgrade.

Actual AppImage replacement and automatic relaunch pass from the qualified alpha.7 default with default/custom native directories. Separate default/custom-profile cases start with two live windows in the retained multiwindow development predecessor, replace the real executable and automatically restore both projects. They verify that old shells terminate and new shells work in their retained directories. The custom directory contains spaces and Unicode characters; the unrelated default profile remains unchanged. All four receipts record original updater transport/integrity, executable hashes and debugger-only launch instrumentation. Current source, installed, portable and automatically upgraded AppImage interfaces have been reviewed.

All 232 package manifests, 5,472 other packed files, 255 seed entries and 803 portable files match the build. The cold-profile portable plugin installation takes 32,106 ms with the original installer policy and unchanged deadlines; the complete install/interaction/removal case and candidate-startup recovery both pass in this full command. Earlier timeout logs remain retained. This passing run does not guarantee installation performance across network environments or qualify the separate manual-download publication variant.

## Prepared default and retained artifacts

The verified runtime is promoted to `.desktop-build/runtime`. All 822 entries, including 710 files, match the candidate's bytes, modes and link targets. The alpha.7 default remains at `.desktop-build/runtime-before-workspace-windows-release` with its original seed inventory `7cf22cb89431b6202fc57c05d209298e71537fd2ad4bf820528566abffbb2bbc`. Both versioned candidates, every preceding archive and failure evidence remain retained.

| Artifact | Path or SHA-256 |
| --- | --- |
| Prepared candidate | `.desktop-build/runtime-workspace-windows-release` |
| Seed inventory | `32f7463bc8ca54d2841bbc7ff713e5d301cb578ff17d959018d733a18eec6bcf` |
| Packaged output | `.desktop-build/packaging-workspace-windows-release` |
| AppImage | `rove-0.1.0-alpha.8-linux-x86_64.AppImage` — `5a2c4cefcd80c193db346b4f5b2fedf872742b6056c12c5453a0ea6367fbce8a` |
| Portable archive | `rove-0.1.0-alpha.8-linux-x64.tar.gz` — `778be40ba05cf2f848a44b1c462b8b285c9d6a7f23a448723329ae6b49a79419` |
| SDK | `.artifacts/workspace-windows-release/sdk/rove-create-plugin-0.1.0-alpha.8.tgz` — `52b7f6bd3ba56a6b900201bd66b11ff1bc6503e20af56026ce90acb115868ea8` |
| Staged application/SDK bundle | `.artifacts/workspace-windows-release/qualification/release` |

The artifacts use Node 24.19.0, Electron 44.11.6 and pnpm 11.7.0. Their explicit update origin `https://updates.example.invalid` is a qualification convention, not a public service or publication destination. The multiwindow predecessor is separately retained at `.desktop-build/packaging-workspace-windows-update-predecessor`; it is a development candidate, not the previously qualified default.

Evidence belongs under `.artifacts/workspace-windows-release/`. `qualification/qualification.json` records the successful complete command, `promotion.json` and `promoted-inventory.json` record the exact default replacement, and `checkpoint.json` records the delivery checkpoint. `preparation-checkpoint.json` retains the preparation and staged qualification evidence. No qualification process remains running.

Public application/SDK distribution, signing, hosted CI, native macOS/Windows, actual assistive technology, real-model module quality, remote workspaces and the full [product completion plan](09-product-completion.md) remain active.
