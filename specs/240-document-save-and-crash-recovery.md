# Document saves and desktop crash recovery

Date: 2026-12-11. Status: implementation with scoped Linux evidence; all 22
affected desktop cases pass across the recorded initial run and corrected-fixture
reruns. The three-layer program remains incomplete.

## User workflow

Closing a native workspace window waits for pending automatic document saves.
The application asks the existing Client owners to flush while their original
Host RPC is still available, then disposes the original kernel and releases the
window. Source-file autosave preferences remain authoritative: a manually saved
Markdown draft stays a draft and does not overwrite its file on close.

When a file cannot be written, the editor keeps the latest typing and exposes its
existing retry action. Restoring filesystem access and retrying saves the current
draft, including changes made after the failed write. If both the file write and
the browser recovery store fail, the existing editor warning remains visible;
window close and application quit respect its beforeunload guard and keep the
live editor available for repair or a separate copy.

Permission, full-storage/quota and read-only provider errors have short translated
guidance. The unchanged original error remains under **Error details**. Retry
controls retain their normal height in narrow panes. Save-conflict detection uses
the original provider codes and conflict messages; a path containing `version`,
`stale` or `changed` is not itself a conflict, and an invalid save response does
not remove the ability to retry.

The native integration now subscribes to the optional editor service as well as
Conversation drafts. Both use the existing browser-storage flush mechanism from
[Desktop crash recovery](140-desktop-crash-recovery.md). Hidden native documents,
source files and manual drafts keep their original SnapshotStore ownership and
keys. A post-publication microtask requests Chromium storage flushing through the
existing, window-authorized native IPC. No document bytes cross that IPC.
The subscription withdraws with its original Cordis injection and drains its
final storage request on disposal.

## Lifecycle and storage

The application emits the awaited original Cordis event `rove/client-flush`
before kernel teardown. The editor service flushes its existing native and source
save queues; each Host write retains the original filesystem authorization and
version guard. The native page makes its content inert during this preparation
so new input cannot race the final save. A failed preparation restores interaction.
This is a persistence opportunity within the existing Client shutdown handshake,
not a new plugin runner or persistence database.

This ordering is necessary because Cordis disposes sibling effects concurrently:
waiting for kernel disposal alone does not ensure that document saves finish
before their Remote provider is withdrawn. Window-close handling now invokes
the same handshake as application quit. Existing renderer-crash recovery and
Host/page ownership continue to operate unchanged.

Browser storage readback establishes acceptance by the browser, not an fsync or
power-loss guarantee. Prompt native flushing fixes the reproduced loss under
whole-instance termination without claiming that an input event still in flight,
an unacknowledged upload, failed storage or OS/device failure has been committed.

## Evidence and reproduced failures

All records are relative to `.artifacts/`. Tests use isolated temporary profiles
and workspaces. They do not modify the daily profile, frozen releases or real
model configuration. Forced termination targets only the test instance's recorded
PID and current descendants; there is no process-name kill.

| Record | Outcome and boundary |
| --- | --- |
| `document-recovery-desktop-01.log` | Both native and Markdown immediate-close tests fail: actual files retain the old text after the native window closes |
| `document-recovery-desktop-02.log` | Waiting for kernel disposal alone still fails both close tests; actual POSIX write failures and retry pass. The run is interrupted after discovering the stale native-document navigation selector in the new crash fixture |
| `document-recovery-probe-01.log` | Diagnostic interception after teardown confirms that the pending draft remains in browser storage while the actual file is unchanged; this is diagnostic evidence, not final acceptance |
| `document-recovery-desktop-03.log` | After the pre-disposal flush, both close tests, both filesystem failure/retry tests and renderer-crash recovery pass. Whole-instance termination still loses the newest native draft, reproducing deferred browser persistence |
| `document-recovery-desktop-04.log` | Seven build-03 Linux cases pass after connecting editor recovery to the existing browser flush: close guard, two immediate-window closes, two real permission failures/retries, renderer termination and whole-instance termination with hidden manual Markdown recovery |
| `document-recovery-desktop-05.log` | Nine build-04 Linux cases pass, adding immediate application quit for both formats and actual 520px Chinese/light recovery presentation |
| `document-recovery-error-reproduction-01.log` | A real-shape permission error for a version-named document is incorrectly classified as a conflict, disabling retry; the focused regression reproduces this defect before its correction |
| `document-recovery-desktop-06.log` | All nine final build-05 cases pass, now using version-named native/Markdown files, enabled retries, collapsed/expanded technical details and compact Chinese/narrow error controls |
| `document-recovery-domain-02.log` | All 261 editor tests pass, including the filename/error-classification correction and existing external-write conflict coverage |
| `document-recovery-build-05.log` | Final desktop source build passes; the existing bundle-size warning remains |
| `document-recovery-renderer-types-02.log`, `document-recovery-scenario-types-08.log`, `document-recovery-host-types-03.log` | Final renderer, desktop scenario and explicit editor Host/new-test type checks pass; scenario types include the corrected document-file and window-restoration fixtures |
| `document-recovery-regressions-01.log` | 16 of 22 affected desktop cases pass. Six fail at obsolete test locators for the history dialog, workspace location or layout controls |
| `document-recovery-regressions-02.log` | Four corrected cases pass: document file/history management, unavailable-window recovery, legacy import and updater restoration. X11/Wayland restart cases reach another obsolete direct split-button locator |
| `document-recovery-regressions-03.log` | Both remaining cases fail because the new pane-action helper is given `Terminal` instead of the actual `Terminal 1` name; this fixture error is corrected without changing product source or restoration assertions |
| `document-recovery-regressions-04.log` | Both remaining X11/Wayland restart cases pass, including retained drafts, saved layouts, window geometry and explicit-launch behavior. Together with runs 01 and 02, all 22 affected cases have passing final-product evidence |
| `document-recovery-gates-01.log` | Original Harness/shell integrity, API and 73 Slot contracts, and all three Slot-scanner tests pass |
| `document-recovery-i18n-02.log` | 2,117 EN/ZH messages and 220 owned UI source files pass |

The renderer crash uses the existing automatic native recovery and checks actual
saved content. The whole-instance crash kills the browser and its descendants,
then reopens the same temporary profile. It verifies actual native-file recovery,
hidden manual Markdown text, unchanged original Markdown bytes until explicit
save, and the resulting saved bytes. The tests contain no test-only storage flush.

Final dark native/Markdown failure screenshots, recovered manual Markdown and
actual 520px Chinese/light recovery have been visually inspected. Native retries
no longer stretch to the height of a long provider path. All 22 affected desktop
cases pass across the initial run and targeted reruns after updating obsolete
fixture selectors; this is not a single uninterrupted 22-case passing run.
The first scenario type check includes an existing
ES2023 `findLast` use through the shared renderer-crash helper; its explicit test
config now uses the corresponding standard library. The first two explicit Host
configs omit the Client/Vite style declarations reached through the new buffer
test; the final config includes those existing declarations. No production types
are weakened. After final acceptance, the test fixture gains a scoped cleanup
timeout so a deliberately blocked close cannot leave its temporary instance live
after a failed assertion; product source is unchanged by that fixture cleanup.

## Remaining acceptance

- Broader interruption timing, concurrent windows/remote transports and native
  macOS/Windows qualification; this Linux source evidence does not qualify a
  packaged release or power loss.
- In-flight attachment bytes that have not yet reached their original provider,
  sustained-use storage/retention policy and history-aware attachment cleanup.
- The remaining writing, knowledge, Agent/module and expanded-delivery work in
  [the complete program](199-document-editor-program.md).
