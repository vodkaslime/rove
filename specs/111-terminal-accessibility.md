# Terminal keyboard navigation and screen readers

This historical checkpoint is superseded for default-runtime and release status by [PTC and accessibility release](113-ptc-accessibility-release.md). Its artifacts and evidence remain retained.

**Status:** Qualified locally on Linux x64 in four source, four independently installed and three packaged Electron scenarios, including actual AppImage startup. The prepared `alpha.5` default and its release artifacts remain unchanged. The full [product completion plan](09-product-completion.md) remains active.

## User behavior

Press **Ctrl+Shift+F6** inside a terminal on Linux/Windows, or **Command+Shift+F6** on macOS, to focus that terminal's workspace tab. Tab and Shift+Tab then navigate the interface; Enter on a terminal tab returns to its shell. The shortcut also works from terminal search and xterm's accessible output rows. An open modal dialog and composing input retain their existing keyboard ownership. Ordinary Tab, Shift+Tab, Escape, Ctrl+C and Ctrl+F continue to reach the foreground terminal application.

Each terminal input has its pane's current name and an accessible description of the navigation shortcut. Renaming, detaching or reconnecting a pane retains the label. The Terminal shortcuts dialog and Terminal settings explain the same interaction.

**Settings → Terminal → Screen reader support** enables xterm's existing `screenReaderMode` option. It exposes terminal rows and announces new output through xterm's original accessibility manager. The setting defaults to disabled, applies to existing and newly created terminals, persists across application restarts and resets through **Restore terminal defaults**. Existing files without the field use the schema default. Changing the setting retains the PTY, process identity, environment and output. Settings provider withdrawal retains the terminal owner; restored presentation adopts the current preference.

## Ownership

The existing Harness Settings schema, file provider and revisioned Client mirror own this boolean alongside the other terminal options. The existing retained xterm owns its accessibility tree and live region; there is no second terminal buffer or announcement service. Rove uses xterm's public textarea to label each input and its existing workspace keyboard handler to focus the corresponding tab. The original Harness subprocess provider continues to own PTYs and cleanup. Imported Harness files and plugin execution mechanisms are unchanged.

## Verification and remaining scope

`tests/terminal-accessibility-scenarios.ts` runs against source, managed and packaged carriers. A raw alternate-screen process records exact key bytes, proving application shortcuts do not leak into the shell while ordinary terminal controls remain intact. The second journey checks live accessible rows and announcements, hidden and new terminals, process identity, keyboard typing, page reconnection, saved-layout restart, defaults and absence of model requests. The Settings replacement scenario also checks repeated withdrawal, replacement and restoration with the screen reader option enabled and disabled.

DOM accessibility and keyboard interaction checks do not establish usability with actual assistive technology. The subsequent Orca checkpoint below supplies real screen-reader integration evidence. Audible usability, macOS/Windows behavior and sustained-output reading remain unqualified. Source, managed and packaged results and initial failures are recorded in `.artifacts/terminal-accessibility/checkpoint.json`. These focused checks do not establish complete product readiness.

[Actual terminal screen-reader integration](123-terminal-screen-reader.md) now qualifies Orca 51.1 announcements and native X11 keyboard navigation in source, independent managed installation, portable and actual AppImage alpha.9 applications. Independent AT-SPI snapshots confirm focus, and page reload retains the shell and subsequent speech. The driver owns a private Mutter/Xwayland session and services. Speech uses ALSA null, so audible usability, braille, native Wayland and other platforms remain unqualified. Initial environment and application-fixture failures remain retained; no application/runtime changes were needed.

The source and managed journeys pass with the final Ctrl/Command+Shift+F6 shortcut. The shortcut avoids the Windows Task Manager chord. The Settings service case, desktop build/typechecks, changed-test compilation and API/import/shell gates pass. Initial failures include the reproduced missing controls, older native startup/picker fixture assumptions, a detached-presentation assertion and the shell-echo race before an alternate-screen assertion. Their logs are retained; none are hidden by skips or error filtering.


## Local candidate and evidence

The candidate is an unreleased development snapshot at the existing `0.1.0-alpha.5` source version. It remains separate from the qualified default and is not a new versioned release. The original installer can reuse same-version packages, so this checkpoint does not establish an upgrade of an existing default installation. No SDK release, public publication or promotion was performed.

- Prepared candidate: `.desktop-build/runtime-terminal-accessibility`; seed SHA-256 `ea7ad766c401a90c16461e068e9a2316388e371d4940908e3dac399540ddd2ba`.
- Packaged candidate: `.desktop-build/packaging-terminal-accessibility`, containing the unpacked executable, AppImage and portable archive.
- Preserved default: `.desktop-build/runtime`; seed SHA-256 `a1e0e6f2a2afa18c0e3250b90c7117371920e88fd948673a0a4434f6e244bd17`.

The candidate's 230 normalized package manifests, 5,429 other packed files and 253 seed files match the source and packaged runtime. All 801 portable-archive files and permissions match the unpacked application, both release archive checksums pass, and the tested executable and application archive remain unchanged after compression. The AppImage launches with its own packaged seed and Chromium sandbox. The dependency lockfile and all 4,995 imported Harness files are unchanged. Source, installed and packaged screenshots were reviewed. No full repository suite, upstream rebuild, hosted CI, real-model or actual assistive-technology qualification is claimed.
