# Reconnect terminals after page replacement

**Status:** Qualified in source, independently installed and packaged Linux x64 applications. This runtime is retained as the predecessor of [Agent terminal sessions](104-agent-terminal-sessions.md); [Renderer recovery](105-renderer-recovery.md) supplies the current default. The attachment-draft predecessor is also retained. The full product completion plan stays active.

## User workflow

Refreshing the desktop page or recovering its renderer reconnects the same Host-owned terminals. Preserve shell identities, working directories, environment variables, foreground applications, command records and current screen state. Retain each project's unsaved tab arrangement within the current Host. Closing a tab, restarting its shell, withdrawing the terminal capability or quitting the application still disposes the corresponding original process owner.

Live reconnection is separate from saved-layout restoration after a Host restart. The latter continues to start fresh shells from saved output and directories. Application-exit process survival remains open; this change introduces no daemon or replacement process supervisor.

## Ownership

The existing native terminal registry retains its original Harness subprocess allocations. Page release disposes the original page Remote requests without disposing those processes. Explicit terminal Client-capability disposal closes every native terminal through that same registry, including retained projects that the current page has not visited. The original workspace-layout owner retains an in-memory arrangement for this Host; explicit Save layout remains the durable operation.

Use the existing headless xterm and SerializeAddon to project live normal and alternate buffers and supported terminal modes. Match the snapshot to parsed output sequence numbers so output arriving during reconnection is neither lost nor replayed twice. Reconstruct presentation without writing replayed input to the shell. A failed connection remains retryable without killing its process.

Live snapshots retain the existing 1 MiB serialized-output limit. Serialization reduces scrollback to fit; if the visible screen alone exceeds the limit, connection fails visibly while retaining the process.

While no browser is connected, the Host xterm answers terminal protocol queries so a foreground program can continue. After connection, the browser resumes that responsibility. Protocol replies do not count as user input for pending operation approval. A departing page invalidates its pending connections before the original Remote cleanup runs.

## Required evidence

- Real shell PID, environment and directory survive repeated reloads, including multiple unsaved tabs and projects.
- A foreground interactive process and alternate screen continue across page replacement; output during attachment is retained once.
- Exited shells, pending creation, failed connection and explicit retry preserve accurate state and ownership.
- Closing tabs, withdrawing terminal capability, Host replacement and application shutdown still join original processes and descendants.
- Existing Remote streams, layout saving, saved output/directory restoration, terminal-only startup, workspace navigation and attachment drafts retain their behavior.
- Source, independently installed and packaged Linux workflows, affected service checks, API declarations and rendered presentation are verified before promotion.

## Current evidence

Twenty-one distinct source Electron scenarios pass across the final regression run and the corrected saved-output journey. They cover pending allocation and close, multiple unsaved shells/projects, exact PID/environment/directory retention, retained exited-shell status and command records, output held across snapshot delivery, connection refusal/retry, foreground raw input, a real renderer crash followed by native reload, terminal-only startup, layout/provider composition, durable attachment drafts, and explicit close/quit cleanup of resistant shells and descendants.

Twenty-one affected runtime/native service cases pass across focused runs. They cover live alternate-buffer/mode serialization, output sequence reconstruction, a real foreground process answering a terminal query without a browser, saved-output behavior, original subprocess lifetimes, duplicate tab refusal, identical tab IDs in independent projects, pending allocation cancellation, departing-page connection refusal, whole-capability cleanup, and original Remote cleanup with or without a terminal provider.

The cross-project capability regression first reproduced a retained-process leak in the earlier build: disabling the Client terminal package only closed surfaces reconstructed by the current page. The fix disposes all native terminal owners through the same Host registry and original subprocess cleanup. The final source scenario verifies the previously unvisited project's actual shell has exited. Initial failures and final runs remain under `.artifacts/terminal-reconnection/`.

Earlier terminal scenarios expected reload to start new shells; their assertions now distinguish live reconnection from full application restart. Saved-output qualification compares actual command records before and after reload, without assuming the shell integration reports an entire semicolon-separated command line. Old startup fixtures use the existing native-startup helper. This checkpoint observed the same native WebContents after explicit native reload, including keyboard input; automatic crash reload is qualified separately in [Renderer recovery](105-renderer-recovery.md).

Production build, desktop typechecking, strict compilation of changed test roots, and the API/import/shell gates pass. The unchanged import manifest verifies all 4,946 upstream files; no new upstream compilation is required or claimed. The independently prepared candidate contains 225 packages, 5,373 matching non-manifest files and matching normalized manifests. Sixteen independently installed Electron scenarios pass, including original package install/update/recovery/removal, cross-project capability disposal and all three new reconnection workflows.

Eleven distinct packaged Electron scenarios pass across focused runs: all three reconnection workflows, five attachment-draft workflows, relocated package installation/removal, legacy-data migration/recovery and actual AppImage startup with Chromium sandboxing. The initial crash test exceeded Playwright's 30-second event wait while the renderer was exiting through the machine's core-dump handler. Native `render-process-gone` observation subsequently verified the actual crash and recovery. The final shared regression terminates the renderer with SIGKILL to avoid core-dump timing, requires the native exit reason, verifies a new renderer PID in the same WebContents, and checks the unchanged foreground-program PID and working keyboard input. That final scenario passes in source, installed and packaged applications.

Source, installed, packaged reconnection and AppImage screenshots have been reviewed. The built package has the same 225-package seed; all 795 portable files and permissions match, and both archive checksums pass. The promoted default also matches every packed file and normalized manifest. Initial failures and successful runs are recorded in `.artifacts/terminal-reconnection/checkpoint.json`; no full repository suite or real-provider quality claim is made.

## Local artifacts and remaining scope

This checkpoint remains at `.desktop-build/runtime-terminal-reconnection` and `.desktop-build/runtime-before-agent-terminals`, with seed SHA-256 `eb6ba1acd683712137206af1ec7dac9a11b17c8f46b08f10d707c1ab2a334adf`. [Renderer recovery](105-renderer-recovery.md) supplies the current prepared default. The earlier attachment-draft default remains at `.desktop-build/runtime-before-terminal-reconnection`, with seed SHA-256 `fc7e018dfc13a4aaff19197b0c24e02fa848dd37382fe69e415fcab9885315aa`.

Matching artifacts are under `.desktop-build/packaging-terminal-reconnection/`: `linux-unpacked/rove`, `rove-0.1.0-alpha.2-linux-x86_64.AppImage`, `rove-0.1.0-alpha.2-linux-x64.tar.gz`, `release.json` and `SHA256SUMS`.

The original installer reuses existing same-version profiles. Local promotion does not upgrade those profiles or publish a release. Automatic renderer-crash reload is qualified in [Renderer recovery](105-renderer-recovery.md); application/Host-exit process continuity remains unsupported. Real-model quality, broader plugin compatibility, public application/SDK distribution and the other product requirements remain open.
