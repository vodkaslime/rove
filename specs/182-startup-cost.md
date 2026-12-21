# Startup cost and feedback

## Problem

An ordinary source launch rebuilt the desktop before opening Electron. On this
machine that build took 9.79 seconds. Electron then took another 6.58–6.76 seconds
to reach an observed ready terminal. During this wait, Rove showed installation
guidance, a progress bar, elapsed time and diagnostic controls even when there
was nothing to install.

Harness already has a small Client boot page: brand, 20px spinner and one status
line. Rove retains that page and its original plugin activation handoff. Native
feedback before the Host is ready now follows the same compact hierarchy.

## Changes

- `pnpm desktop:start` launches the existing source build. It checks for the
  required desktop and runtime outputs and explains how to build if absent.
- `pnpm desktop:build` builds explicitly; `pnpm desktop:dev` builds and launches.
- Ordinary native startup shows ROVE, a small spinner and “Opening workspace…”.
  It has no progress bar, elapsed timer, diagnostic controls or setup warning.
- The original package manager's subprocess output and transaction hooks mark
  actual installation/update activity. Unchanged-profile verification stays
  compact. Setup state survives health checks and restart, and resets on retry.
- Actual setup retains redacted progress, diagnostics and safe Quit behavior.
  Failure retains the existing recovery actions and expandable error details.
  Startup headings inherit the page foreground to remain legible before the
  Client theme is available.

## Measured Host work

The original incremental Client module registry repeatedly generates individual
plugin combo scripts and indexed source maps as each additional package joins
the graph. The baseline CPU profile attributes substantial self time to
`buildCombo`, character-by-character newline counting and identity-map encoding.

Keep the original registry and optimize those internal operations:

1. Reuse individual combo artifacts by record identity and explicit revision.
   A weak map retains only the current artifact for a live record. Unrevisioned
   batch generation still runs normally; a new record never shares an old
   record's cached artifact.
2. Preserve original `rebuilt()` revision calculation over both script and map
   bytes. Code or map changes invalidate reuse. Removing a plugin removes its
   served response through the original composition path.
3. Count newlines with native string search. Encode identity mappings with
   string repetition instead of building an intermediate array.

This is a documented adaptation inside Harness's existing registry, recorded in
the import manifest and reproduced by `scripts/harness-client-artifacts.mjs`.
Source, emitted ESM and the Host bundle change together. The importer rejects
unexpected upstream shapes. No public API, dependency or persisted cache is added.

Graph ordering, missing-bundle failures, cyclic-dependency checks, original
Cordis activation, HMR ownership, package transactions and authorization remain
unchanged. Rove's final registry activation audits remain in place; the runtime
composition file is byte-identical to its pre-change copy.

## Measurements — 2026-12-08

The independent Node Host probe fell from 4,702 ms to 2,330 ms. Initial boot fell
from 3,680 ms to 1,571 ms; the retained final registry audit fell from 610 ms to
397 ms. These are individual observations on the development machine, with an
isolated temporary workspace/profile and no model requests.

Regular Electron runs use the same fresh/existing/repeated-profile procedure:

| Profile | Before: terminal observed ready | After: terminal observed ready |
| --- | ---: | ---: |
| Fresh | 6,728 ms | 4,504 ms |
| Existing | 6,575 ms | 4,485 ms |
| Existing, repeated | 6,757 ms | 4,419 ms |

The median falls from 6,728 ms to 4,485 ms, about 33%. The first window appears
after 460–540 ms in the new regular runs. Removing the automatic build also
avoids the separately measured 9.79-second compilation on each source launch.

A subsequent diagnostic run attaches the original Host and browser stage hooks:

| Profile | Before: Host start to ready | After: Host start to ready | After: terminal DOM ready | After: terminal observed ready |
| --- | ---: | ---: | ---: | ---: |
| Fresh | 4,962 ms | 2,429 ms | 4,055 ms | 4,401 ms |
| Existing | 4,754 ms | 3,605 ms | 5,863 ms | 6,252 ms |
| Existing, repeated | 4,720 ms | 3,637 ms | 5,897 ms | 6,102 ms |

The later trace has substantial variation; all results are retained. Other
rendering work was active on this shared workstation when the trace finished.
These observations establish the removed work and measured improvement, not a
fixed startup-time guarantee or an attribution of all variation to system load.
The measurement starts at Electron launch, excludes compilation and observes
terminal readiness through Playwright. Polling can lag the actual DOM change.
It does not measure OS cold-cache startup, large user histories, remote workspaces
or installed release performance.

## Verification

- Desktop build and desktop typecheck pass. Harness provenance, Client Slot,
  runtime API and shell integration checks pass.
- Six registry/progress cases pass, including code rebuild, map-only rebuild,
  plugin withdrawal, missing bundles, cyclic dependencies and progress redaction.
- Six source Electron scenarios pass: real package Client delivery, missing
  dependencies, transient boot failure/retry, late provider recovery, Client HMR
  failure/recovery and native startup/reload/first terminal.
- Three managed startup scenarios pass: failed installation with retry and
  unchanged-profile restart, Quit during installation, and window close during
  installation. They check normal process exit and absence of orphaned installers.
- The actual `pnpm desktop:start` command reaches a ready Electron terminal
  without invoking compilation, and exits normally. An isolated missing-build
  launcher returns clear build instructions before loading Electron.
- All three artifact adaptations reproduce the checked files exactly. 144
  comparisons with the previous generator preserve script and map bytes across
  empty input, LF/CRLF, Unicode, debug trailers, authored maps and batch assembly.
  Record replacement, code rebuild and map-only invalidation are covered.
- Native screenshots cover ordinary loading, original Client loading, actual
  installation, failure and an unchanged installed-profile restart. A subsequent
  focused installation/retry run checks the final heading contrast correction.

Evidence is under `.artifacts/startup-improvement/`; the earlier measurements
remain under `.artifacts/startup-review/`. No real-model or local inference runs
are part of this work. The managed tests use the retained runtime seed in temporary
profiles and exercise the changed source shell. Their independently installed
shell remains the retained build. No release inputs were rebuilt or promoted,
and these checks do not qualify a new portable, AppImage, macOS or Windows release.
