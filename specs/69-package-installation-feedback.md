# Package installation feedback and executable qualification

## User workflow

Desktop Plugins retains Harness's original installation, update and removal operations. An operation now displays its target, elapsed time and phase: preparing, downloading/installing, checking, activating, restarting, completed or failed. Package-manager output includes actual resolution counts, download retries and command errors. A details control and Copy details action remain usable during an installation. Failed operations leave the original action controls available for a corrected retry.

Progress belongs to Electron's current operation, rather than the management page. Closing, reopening or reloading that window reads the same operation and keeps mutation controls disabled while it is active. Completion refreshes installed versions. Progress-read failures are visible and retried. The main workspace retains its existing transition screen and points to Desktop Plugins for details. This does not add an installation-cancellation API or change the original shutdown wait.

The application retains one bounded, process-local output transcript. Complete lines are stripped of terminal escape sequences and redact the environment model key, bearer tokens, URL credentials and explicit credential fields before publication; split chunks do not expose an unfinished credential-bearing line. Oversized pending lines are dropped with a marker, and the retained output is limited to 65,536 characters. A subsequent operation replaces that transcript. The read and copy IPC methods are restricted to the dedicated management window, using the existing sender checks; the workspace page receives no management bridge.

## Original mechanisms

A checked import adaptation adds an optional output observer to the original DesktopProjectManager constructor. Its existing stdout/stderr collector invokes that observer after collecting its own bounded failure diagnostics. Observer failure does not fail the underlying package transaction. Package commands, registry policy, process ownership, lock handoff, health checking, directory activation and rollback remain unchanged. Rove's existing lifecycle hooks project phases, and the original management renderer adds a small presentation of the application snapshot.

The management page reads progress at most once every 500 ms, with a single outstanding request. Page departure stops polling. Inventory refreshes preserve edited target versions and the focused version input, including after a busy-Agent refusal; the user can retry the intended update without re-entering a version. This is UI observation; it does not schedule or control package commands.

## Offline seed completeness

The preceding installed regressions exposed missing Linux platform binaries for the bundled Codex and Claude Agent SDK providers. pnpm treats these packages as optional and can return success after failed downloads. An offline reinstall alone therefore did not establish executable availability; subsequent online mutations retried the missing packages.

Desktop preparation now invokes the actual packaged Codex and Claude executables with `--version` after its clean offline reinstall. Missing or unusable binaries fail preparation before the output seed is replaced. The seed records the observed executable versions in its integrity inventory. This checks local startup without model requests or credentials; it does not qualify live external Agent tasks.

Preparation resolves a lockfile in a fresh private store before downloading its frozen graph. The download phase allows up to 30 minutes for a large archive on a slow connection, using pnpm's existing timeout option; metadata resolution retains its ordinary timeout. The installed application's timeout and retry policy remain unchanged. The clean offline reinstall and executable checks remain mandatory.

Preparation uses the typed `install --fetch-timeout=1800000` option. The generic `--config.fetch-timeout` override preserves a string in the bundled pnpm version and prevents its download requests from starting. A one-package registry installation reproduces that failure with the generic override and completes with the typed option. The earlier stalled preparation is not qualification evidence.

For repeated builds, `node scripts/prepare-desktop-runtime.mjs OUTPUT --cache-runtime PREPARED_RUNTIME` can populate the private store from an earlier Rove seed. The original seed-integrity verifier and archive extractor run before packing or network access. The source runtime remains unchanged; the build does not read the user's global pnpm store. Current packages are still packed, the lockfile is resolved, and the frozen install, clean offline reinstall and executable checks remain mandatory. A cache can retain content from the selected earlier Rove build; fresh preparation remains the default. Linux qualification passed both a damaged-cache refusal and complete cache-assisted preparation with current packages.

## Qualification

Linux qualification passed at the [Creator checkpoint](73-creator-mode.md). Native tests exercise credential-split output, bounded retention, retry messages, a real failing subprocess through the original public package transaction, active-profile preservation and subsequent lock acquisition. Independently installed Electron verification passed active progress, management-window replacement, copied details, failed candidate recovery, successful retry and installation/update/rejection/removal. The formerly failing child-module registry and export regressions also passed against the new 204-package seed. Fresh preparation and verified-cache preparation both passed clean offline reinstallation and actual Codex/Claude executable startup. The full product goal and other-platform qualification remain in [Product completion](09-product-completion.md).

The [Terminal output restoration](75-terminal-output-restoration.md) regression exposed a progress-refresh race that reset an edited target version after a busy-Agent refusal. The checked importer now retains edited targets and focused input selection when rendering the refreshed inventory. The final independently installed Linux scenario verifies refusal, cancellation, retained version intent through a real refresh, successful update, bad-Host rollback and removal. Original package transaction behavior is unchanged.
