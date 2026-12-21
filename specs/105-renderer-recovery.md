# Restore the interface after renderer failure

**Status:** Qualified in source, managed-profile and packaged Linux x64 workflows. This runtime is retained as the predecessor of the current default in [Versioned release upgrades](107-versioned-release-upgrades.md). The full product completion plan stays active.

## User workflow

An unexpected renderer termination reloads the existing native window and reconnects its original Host. Retain live visible terminals, Agent-owned shells, selected conversation, saved drafts and unsaved terminal arrangement. Recovery must not rerun a command, resubmit an input or restart the Host. Ongoing Agent work continues through the original runtime and appears again through its canonical history and live subscriptions.

A second renderer failure within a minute presents a native dialog instead of repeatedly refreshing. The user can reload, keep the window open to inspect plugins through the application menu, or quit. Renderer launch/integrity failures also require an explicit choice. Normal application shutdown and a closed window do not trigger recovery.

## Ownership

The Electron window owns recovery. It awaits the existing page-release operation before reloading, preserving the original Remote cleanup and Host subprocess owners. In-progress package or workspace replacement keeps its existing owner and reload path. Recovery checks the current native window and renderer before acting and after the native dialog, so shutdown or a manual reload cannot be followed by an obsolete recovery action.

No plugin runtime, evaluator, authorization mechanism, process supervisor or persistent recovery registry is introduced. The existing page-reconnection and draft-storage implementations retain their responsibilities. Host/application exit still ends terminal processes; this workflow recovers only the native interface.

## Required evidence

- Abruptly terminate the actual renderer and observe automatic native reload, a new renderer PID in the same WebContents and unchanged terminal/Host process identities.
- Preserve a foreground alternate-screen program and usable keyboard input, unsaved split layout, selected conversation and durably saved text/file/image/terminal drafts.
- Keep an active Agent request running once, recover its completed result and retain Agent-owned terminal state without replaying historical work.
- Repeat the failure to exercise the native dialog, explicit reload, keeping the window open, manual menu reload and quit cleanup.
- Recover while native installation is pending without duplicating installation or starting a second Host; retain ordinary startup, package, page-reconnection and shutdown regressions.
- Recover a renderer killed before the first document finishes loading without letting the failed original navigation terminate native startup. Ordinary load failures still report their error.
- Verify source, independently installed and packaged Linux workflows, affected compilation and rendered output before promoting a new default.

## Current evidence

Eleven distinct source Electron scenarios pass across focused runs. They cover actual renderer termination, automatic reload in the same WebContents, foreground raw keyboard input and alternate screens, retained visible and Agent-owned shell state, unsaved split layouts, exact file/image/terminal drafts, original request completion while the renderer is absent, canonical cold history, repeated-failure choices, obsolete dialog answers, quit cleanup, ordinary startup and prior Agent-terminal/page-reconnection workflows.

The initial-document regression reproduced a native startup failure: the original `loadURL` promise rejected before Electron reported renderer termination, causing the application to quit. The initial load handler now waits one native event cycle before checking the original recovery operation and crash state. That actual first-document crash now recovers; a separate refused-resource case still reports the original load error and exits. No general load error is suppressed.

Initial test observations attempted to evaluate JavaScript before the replacement document finished loading. Electron can leave such an observation pending in the crashed context. The test helpers now await native load completion or check native loading/crash state before reading the recovered page. The actual foreground-process scenario independently verifies automatic recovery. A stale startup assertion expecting a new terminal after reload now checks preservation of the same terminal.

Eleven managed-profile scenarios pass, including all three recovery journeys reopened from the independently installed native application, crash recovery during initial installation, original package transactions, startup/quit workflows and terminal reconnection. The recovery cases verify the installed application path before terminating its renderer. Source, installed and initial-installation screenshots have been reviewed.

Ten distinct packaged Electron scenarios pass: all three recovery journeys, recovery during initial installation, all three terminal-reconnection workflows, relocated application/plugin operations, legacy-data recovery and actual AppImage startup with Chromium sandboxing. Packaged recovery, installation and AppImage screenshots have been reviewed.

The production build, final desktop compilation/typecheck, strict changed-test compilation and API/import/shell gates pass. All 4,986 imported upstream files remain unchanged. Prepared, packaged and promoted runtimes match all 5,421 non-manifest files and 230 normalized manifests. All 800 portable-archive files and permissions match the unpacked application, and both artifact checksums pass. Exact scenario lists, initial failures, artifact hashes and scope limits are recorded in `.artifacts/renderer-recovery/checkpoint.json`. This native-only milestone does not claim a runtime unit suite, a full repository test run, new upstream compilation or real-model quality.

## Local artifacts and remaining scope

The renderer-recovery runtime remains at `.desktop-build/runtime-renderer-recovery` and `.desktop-build/runtime-before-release-upgrade`, with seed SHA-256 `bb9f52eefdc6afd52aaf5fc86ce2d5b7993f5ed527f91ce9fb9b7772f64c76f0`. [Versioned release upgrades](107-versioned-release-upgrades.md) records the current prepared default. The previous Agent-terminal default remains at `.desktop-build/runtime-before-renderer-recovery`, with seed SHA-256 `d3622bf70d59e61bce653ad8569108af0299f92b2349e07d8f04ca5c2184989a`.

Matching artifacts are under `.desktop-build/packaging-renderer-recovery/`: `linux-unpacked/rove`, `rove-0.1.0-alpha.2-linux-x86_64.AppImage`, `rove-0.1.0-alpha.2-linux-x64.tar.gz`, `release.json` and `SHA256SUMS`.

The original installer reuses existing same-version profiles. Local promotion does not upgrade those profiles or publish a release. Application/Host-exit process continuity, real-model creation/repair quality, broader plugin/version coverage, public application/SDK distribution, macOS/Windows qualification and the other [product requirements](09-product-completion.md) remain open.
