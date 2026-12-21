# Native startup feedback

**Status:** Qualified locally on Linux x64 in source, independently installed
and packaged applications. [Queued attachment editing](94-queued-attachment-editing.md)
records the successor prepared default and artifacts; this runtime remains available. Full product scope stays in
[Product completion](09-product-completion.md).

## User behavior

Rove opens its native window while preparing the workspace and bundled
runtime. The page shows the current setup phase, elapsed time and bounded,
redacted installer output. Reloading the page reads the same operation;
it does not start another installation. Copy startup details uses the same
redacted transcript as the package-management window.

The page renders before awaiting its first native status response. The
original seed verification and extraction can occupy the native event loop;
the renderer keeps its loading indicator and elapsed clock active during
that interval. Status polling continues while Quit waits for the transaction.

The original Client kernel starts after native preparation and remembered
workspace selection finish. Startup errors retain the existing Retry,
Retry with a new conversation, workspace navigation and legacy-data review
controls. Retry loads its progress page before admitting native preparation,
just as the first launch does. After native preparation releases the mount
point, the original `AppWebEntry` attaches its own plugin-loading page and
starts the original Loader. A delayed Client plugin keeps that original
progress page visible until its activation completes.

Quit waits for the admitted original installation transaction, then drains
the Host and native settings. The visible page explains this wait. It does
not claim to cancel the installer or forcibly terminate its transaction.

## Ownership

The original Harness desktop installer, staging, health check, activation,
rollback and Host process remain unchanged. The native carrier reuses its
existing startup promise and `PackageProgress` presentation. It owns only
window timing, authenticated status/copy/quit delivery and Client boot
readiness. No installer, runtime scheduler or plugin lifecycle is added.

A page begins owning a Host generation when it requests that Host's Client
bootstrap, rather than when its loading page finishes. Reload and shutdown
continue to release the actual page-owned terminal and plugin contributions.
The native loading page has no Client context to drain.

Initial startup canonicalizes the workspace after the native page loads and
before looking up its remembered Session or resolving relative overlays. A
symbolic-link launch therefore selects the same project and conversation as
its real path. An explicit `ROVE_SESSION_ID` takes precedence. This initial
lookup does not run again on Retry, so **Retry with a new conversation** can
clear an invalid remembered selection without immediately restoring it.

## Required evidence

- Delayed actual Host activation with a visible window, page reload,
  duplicate-retry refusal, successful terminal use and page cleanup. A
  deliberately occupied native event loop verifies independent elapsed feedback.
- Delayed real installer invocation, chunk-split credential redaction,
  retained progress, copied diagnostics, failure and manual retry.
- Quit during initial installation, repeated quit, installer completion,
  continued progress, actual window closure, process cleanup and subsequent
  installed application startup.
- Source and independently installed regressions for original browser boot,
  terminal-only composition, remembered selection and existing recovery.
- Symbolic-link startup retains the exact canonical workspace and remembered
  Session without creating extra conversations. Explicit Session selection
  overrides the remembered choice, and a fresh-conversation retry preserves
  the existing history.
- Packaged startup behavior and visual review before promoting a new seed.

## Linux qualification

Ten distinct source Electron scenarios pass on the current implementation. They cover
delayed Host and Client activation, the original visible plugin-loading page,
elapsed feedback while the native event loop is occupied, page reload and
terminal cleanup, invalid configuration and retry, live configuration repair,
repeated quit with an admitted settings write, alternate renderer startup,
terminal-only startup/restoration and the complete legacy-data recovery journey.
The extended bootstrap scenario first reproduced a lost remembered selection
when reopening through a symbolic link. It now verifies that selection, exact
conversation inventory and explicit Session precedence. The legacy-data journey
also reopens through a symbolic link, and the missing-conversation scenario
verifies that a fresh retry preserves the existing history. Missing startup
directories retain recovery navigation to an existing project.

Existing workspace tests now wait for native readiness separately from their
original Client assertions. A package restart waits for the actual new document
before checking its terminal and composition. Shutdown tests retain the actual
child process and observe its exit event rather than querying Playwright's
released application handle. Conversation identity and history assertions are
unchanged. Startup scenarios separately wait for the native document's actual
`domcontentloaded` event before asserting its loading UI: Playwright's
`firstWindow()` reports window creation, not document readiness. Two earlier
five-second visibility assertions timed out without this wait. Their logs,
error contexts and available trace are retained. The corrected source, installed
and packaged scenarios pass without changing the five-second visibility
assertion or the independent-clock check. The deliberately paused installer
remains the original transaction; the fixture delays its pnpm invocation and
then runs the real executable.

Ten distinct installed scenarios pass across focused runs. They cover the same
canonical selection, explicit Session precedence, missing-conversation and
missing-directory recovery, original browser composition, terminal-only startup
and restoration, package download failure, and all three installation-startup
journeys. The latter verify redacted progress, copied details, reload, failure,
manual retry, Quit, actual window closure, repeated exit requests, real process
exit, installer/Host PID cleanup and reopening through the independent shell.

Six distinct packaged scenarios pass across focused runs. Three exercise the
same startup journeys through a relocated packaged executable; the others
cover packaged terminal/model/history/plugin operations, the complete legacy
data journey including symbolic-link selection, and an actual AppImage launch
in extraction mode. Chromium sandboxing remains enabled. The portable archive's
795 files match the unpacked application, with no differences or missing files.

The desktop build and typecheck pass. The candidate's 225 packages, 5,365 packed
files and normalized manifests match the current source/build. The API gate,
4,946 Harness import hashes and seven shell integration hashes pass. Two
package-progress service cases pass. Source startup, failure, closing and
original Client loading screenshots have been reviewed, including packaged
installation, failure and closing states. The checkpoint, retained failures,
source/test hashes, artifact checksums and promotion record are under
`.artifacts/startup-feedback/`; `checkpoint.json` identifies the final evidence.

## Prepared runtime and artifacts

This qualified runtime is retained at `.desktop-build/runtime-before-queue-attachments`. Its seed inventory SHA-256 is
`9cad60ba76de301d3592e318f6c13d80c39b251a9fe0ff9424055ae63596a1d7`.
The candidate remains at `.desktop-build/runtime-startup-canonical`, and the
preceding packaging runtime remains at `.desktop-build/runtime-before-startup-feedback`.

The matching local artifacts are in `.desktop-build/packaging-startup-canonical`:

- `linux-unpacked/rove`
- `rove-0.1.0-alpha.2-linux-x86_64.AppImage`
- `rove-0.1.0-alpha.2-linux-x64.tar.gz`
- `release.json` and `SHA256SUMS`

Build and launch commands remain those in [Desktop packaging](92-linux-desktop-packaging.md).
The original installer reuses existing same-version profiles; promoting a local
prepared seed does not upgrade them or publish a release. This checkpoint does
not establish real-model quality, hosted CI execution, public distribution,
signing, automatic updates, other-platform support or whole-product completion.
