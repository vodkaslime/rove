# Agent-owned terminal sessions

**Status:** Qualified in source, independently installed and packaged Linux x64 applications. This runtime is retained as the predecessor of the [renderer-recovery](105-renderer-recovery.md) default; the terminal-reconnection predecessor is also retained. The full product completion plan stays active.

## User workflow

An Agent can open its own shell or REPL, send input across turns, read retained output, interrupt a foreground program, list its sessions and explicitly close them. Use the original Harness `dsh-terminal`, `dsh-terminal-bash` and `dsh-tool-terminal` packages. Sessions belong to the exact initiating Agent and remain separate from the user's visible terminals.

The Workspace, Creator and Shell presets expose the original six tools. `terminal_read` keeps its original Harness meaning; Rove's visible-screen reader becomes `terminal_screen`. Existing terminal capture, input, command records and layout behavior retain their owners. Old conversation records remain unchanged. Authors whose copied prompts refer to the former visible `terminal_read` must update that reference to `terminal_screen`; custom source is not rewritten.

The Persistent shell preset uses the original `dsh-tool-bash-persistent` or `dsh-tool-pwsh-persistent` consumer under its original `bash` or `pwsh` name. Ordinary presets retain their one-shot shell tools. The original terminal tools provide interactive sessions and background sends through the existing Jobs service.

## Ownership and composition

The Host composes the original terminal registry and platform-selected backend through ordinary Loader rows. The original backend uses the existing sandbox policy, Session projections and subprocess provider. Keep original ownership checks, mode-change fencing, cancellation, output bounds, startup rollback and awaited owner/service disposal. The original upstream implementations and model-facing schemas remain unchanged.

Both explicit terminal tools and persistent shell consumers use the same Host registry, as supported by the original SDK composition. The backend's original per-Agent mode fence tracks one registry. A regression reproduced that composing a second private registry for the same Agent could overlook its still-running shell after another registry became the fence's target; Rove therefore composes one registry for these consumers.

The persistent consumer retains its original shell cache. If another tool explicitly closes that cached shell, the next persistent command reports the missing session and resets its cache; a subsequent retry starts a fresh shell. This behavior is inherited and must remain visible rather than silently replaying the failed command. A normal `exit` through the persistent tool reports the reset directly.

Use the current Session's sandbox policy when opening a session. The original backend refuses a sandbox-mode change while that owner has active or pending terminals. Close those terminals before changing the mode. There is no new permission system, evaluator or process supervisor.

These terminals are process-local and line-oriented. They do not survive Host/application exit, attach to visible xterm panes or establish full-screen interactive fidelity. Renderer replacement leaves Host-owned sessions running; cold conversation replay must not automatically rerun historical commands.

## Required evidence

- Reproducible imports from the pinned upstream build, preserving the original service, backend and tool implementations.
- Real shell state and REPL input across Agent turns, exact-owner rejection, independent conversations and cold replay.
- Original confinement, mode-change refusal, cancellation, foreground signals, background Jobs and process cleanup on close, owner disposal, provider withdrawal and application shutdown.
- Original persistent Bash execution through the selectable preset, copied preset support and platform-explicit PowerShell qualification.
- Visible terminal reads/input and historical records remain usable alongside the original tools without duplicate registration.
- Source, independently installed and packaged Linux user journeys, affected service checks, rendered presentation and matched package artifacts before promotion.

## Current evidence

Two retained independent upstream builds reproduce all 4,986 imported source/artifact files. The five added packages contribute 40 files; the preceding 4,946 files are unchanged. All 35 added source and built files are also byte-identical to the retained upstream build; the five manifests use the recorded import transformation. No new upstream compilation is claimed. The production build, desktop typecheck, strict changed-test compilation and API/import/shell gates pass.

Thirty-nine affected runtime cases pass across focused runs, including seven new Agent-terminal cases and existing Preset, visible-input, permission, terminal-only startup and Host-provider lifetime regressions. An actual generated Host plugin discovers the original `terminals` API, opens a real terminal through it, and closes that process when the original runner disposes its Cordis effects. The two-registry permission regression fails under the rejected composition and passes under the shared registry.

Ten source and nine independently installed Electron scenarios pass across the two new journeys and Preset, visible-terminal context/input, dynamic-plugin, package-transaction, unchanged published-plugin and page-reconnection regressions. They verify actual model tool dispatch, exact shell state/PIDs, owner refusal, page reload, conversation switching, cold replay, quit cleanup, Persistent shell selection and visible permission refusal/recovery.

Eight packaged Electron scenarios pass: both new Agent-terminal journeys, all three page-reconnection workflows, relocated application/plugin operations, legacy-data migration/recovery and actual AppImage startup with Chromium sandboxing. Source, installed, packaged and AppImage screenshots have been reviewed. Prepared, packaged and promoted runtime inventories each match all 5,421 non-manifest files and 230 normalized manifests. All 800 portable-archive files and permissions match the unpacked application, and both archive checksums pass. Initial failures and exact scenario lists are recorded in `.artifacts/agent-terminals/checkpoint.json`; neither a full repository test run nor real-model authoring quality is claimed.

The optional runtime case passes with official PowerShell 7.5.4 on Linux, selected through an explicit backend patch and copied preset. Actual model calls preserve environment, directory and PID; an explicit interactive session shares the permission fence, shell exit resets state, and Host disposal closes the process. The initial test incorrectly expected Bash's exit-zero text for a successful silent PowerShell command; the original PowerShell consumer returns no output in that case. The assertion now follows that behavior without modifying the imported implementation. The downloaded executable is verified against its official SHA-256 and is local test tooling, not a bundled application dependency. Native Windows remains unqualified; subsequent Linux packaged execution is recorded below.

### PowerShell desktop qualification in progress

`tests/powershell-agent-scenarios.ts` adds the corresponding source, independently installed, portable and AppImage journeys using the unchanged original backend and persistent consumer. It duplicates the shipped Persistent shell preset through Settings, selects PowerShell in the copied composition and uses the ordinary Agent input to exercise persistent environment, directory and PID, page reload, an independent explicit terminal, shared permission-mode refusal, shell reset, Host cleanup and cold history replay without command re-execution. Observations, model requests and screenshots belong to each test's output directory.

The dedicated strict TypeScript check passes. The retained official PowerShell 7.5.4 Linux archive still matches its recorded SHA-256, and its executable reports that version. The independently built dev.8 source journey passes in 34.1 seconds, with its screenshot, distinct shell PIDs, retained state and cold replay observations reviewed. The first managed journey fails before shell operations because spreading the underlying fixture snapshots its `app` getter before launch. The shared Agent fixture now forwards that getter, preserving the actual installed-path and packaged-app assertions; both PowerShell type programs pass after this test-only correction. Corrected installed, portable and actual AppImage journeys all pass, including cold replay and shell cleanup, with screenshots and direct observations reviewed under [PowerShell and SDK delivery](144-powershell-sdk-delivery.md). Complete release qualification remains required. The original failed run and all production application bytes remain retained. Source tests can select the frozen application through `ROVE_TEST_SOURCE_APPLICATION`; installed tests select its matching runtime through `ROVE_TEST_RUNTIME`; packaged tests use the actual executable through `ROVE_TEST_EXECUTABLE`. All require `ROVE_TEST_PWSH` pointing to the external interpreter. Preparation evidence is `.artifacts/powershell-agent-delivery/checkpoint.json`. Visible-user-terminal PowerShell integration and native Windows behavior remain separate work.

## Local artifacts and remaining scope

This checkpoint remains at `.desktop-build/runtime-agent-terminals` and `.desktop-build/runtime-before-renderer-recovery`, with seed SHA-256 `d3622bf70d59e61bce653ad8569108af0299f92b2349e07d8f04ca5c2184989a`. [Renderer recovery](105-renderer-recovery.md) supplies the current prepared default. The previous terminal-reconnection default remains at `.desktop-build/runtime-before-agent-terminals`, with seed SHA-256 `eb6ba1acd683712137206af1ec7dac9a11b17c8f46b08f10d707c1ab2a334adf`.

Matching artifacts are under `.desktop-build/packaging-agent-terminals/`: `linux-unpacked/rove`, `rove-0.1.0-alpha.2-linux-x86_64.AppImage`, `rove-0.1.0-alpha.2-linux-x64.tar.gz`, `release.json` and `SHA256SUMS`.

The original installer reuses existing same-version profiles. Local promotion does not upgrade those profiles or publish a release. Automatic renderer-crash reload is qualified in [Renderer recovery](105-renderer-recovery.md). Application/Host-exit terminal continuity, real-model creation/repair quality, broader plugin/version coverage, public application/SDK delivery and the other [product requirements](09-product-completion.md) remain open.
