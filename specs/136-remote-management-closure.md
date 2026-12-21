# Remote management during native closure

**Status:** In progress. An actual SSH/Electron scenario reproduces a stale management window in the retained `alpha.10-dev.4` application. The final isolated correction passes workspace closure, readable progress, application quit and reopening. The final three-case run passes closure and startup repair, and retains one package-install timeout. A focused retry of that package workflow passes with the same application bytes and unchanged deadlines. The prepared alpha.9 default and the dev.4 release candidate remain unchanged.

## Behavior

Closing a plugin manager does not cancel an admitted remote transaction. Reopening the manager displays the original transaction's progress and keeps mutation controls disabled. Closing its remote workspace waits for that transaction, then retires both the workspace and its management window. Progress remains readable while closure waits; the local workspace and its shell remain usable.

Application quit also waits for admitted remote changes before draining connections. Reopening the application and remote project exposes the committed configuration and saved modules. The existing remote operation, original installer, native quit handler and Cordis lifecycle retain ownership; this change adds no transaction or execution mechanism.

The native manager's existing close callback now accepts both ordinary remote-window identities and startup-repair identities. Ordinary workspace closure invokes it when the native window closes. Reading the local progress snapshot is permitted during closure; mutation admission still requires an open workspace.

## Verification

`tests/remote-management-closure-scenarios.ts` holds a real candidate in an ordinary plugin's asynchronous `apply()` using fixture-owned marker files. The test exercises the native editor and original installation transaction, closes and reopens management, requests native workspace closure, and releases the candidate. It checks a retained local shell PID, committed source, absence of the original pending transaction, closed native windows and restored module views. A second admitted candidate covers native application quit, clean process exit and subsequent application/project reopening.

The test requests `app.quit()` directly and observes a subsequent main-process turn before releasing the candidate. It keeps Playwright's control connection available for that observation. Teardown releases every fixture gate before draining the application and isolated SSH Host.

Evidence is retained under `.artifacts/remote-management-closure/`:

- `source-first.log` and `source-first-results/` reproduce the dev.4 failure: the workspace closes, but its manager remains open with an unavailable-progress error. Its failure screenshot was inspected.
- `source-corrected.log` and `source-corrected-results/` pass the first correction in 1.8 minutes, including native quit and reopening. This run precedes the additional progress-read assertion.
- `source-final.log` and `source-final-results/` pass the final closure scenario in 1.8 minutes. Its waiting-progress and reopened-application screenshots were inspected. The package-management case exceeds its unchanged 180-second initial-install assertion while `pnpm add` is still running; its failure screenshot shows installation in progress. Registry HTTPS connections were observed, but detailed package output was not retained by the previous collapsed-panel failure attachment, so no definitive network root cause is claimed. The child exits naturally during teardown; no signal is sent. Subsequent failures now attach the actual package-output text. The startup-repair case passes in 3.8 minutes; the complete run finishes with two passes and one failure. `package-retry.log` records the subsequent focused package-workflow pass in 5.1 minutes against the same application bytes and deadlines. The original timeout remains retained.
- `before/` retains the original source and release-qualification command. `candidate-desktop-first-correction/` retains the first corrected build. `candidate-desktop/` contains separately emitted native code and the unchanged renderer/dependencies for the final checks. The original `apps/desktop/dist` and packaged release bytes are not overwritten.
- `isolated-build-progress.log` retains the initial compiler rejection of a misplaced progress edit. `isolated-build-progress-corrected.log` records the corrected native build.

Native tests use a private `dbus-run-session` and headless Mutter virtual display, separate from the running dev.4 release qualifier. `ROVE_TEST_SOURCE_APPLICATION` selects the isolated desktop through the shared fixture. This is Linux native Wayland evidence, not macOS/Windows qualification.

The source and relocated packaged entries share the scenario. Future release qualification includes it in source, portable and AppImage stages. The already-running dev.4 qualifier loaded its preceding command and cannot qualify this subsequent correction. New application bytes and complete matching delivery evidence are required before promoting the correction.

## Remaining work

Qualify a new versioned desktop/SDK candidate containing the correction; the focused native closure, startup-repair and package workflows now have passing evidence, with the initial timeout retained. Forced process death, broader interruption phases, remote permanent deletion, independent simultaneous clients, cross-target Host acquisition, real-model quality, public distribution and native macOS/Windows execution remain in the full [product completion objective](09-product-completion.md).
