# Actual Orca terminal, module and editor checks

These tests run Rove with Orca, AT-SPI and Speech Dispatcher in a private
Mutter/Xwayland desktop session. They check actual screen-reader announcements
and native keyboard navigation, alongside independent AT-SPI focus observations.
They are separate from the ordinary desktop suite because they require system
assistive-technology and compositor packages.

## Requirements

Build the application with `pnpm desktop:build` first. Use Linux with Python 3,
PyGObject's GTK 3 and AT-SPI 2 bindings, the Python `speechd` client, Mutter with
headless/Xwayland support, Orca, Speech Dispatcher, eSpeak NG, `dbus-run-session`,
`gdbus`, and the X11/XTest shared libraries. The qualification environment uses
Fedora 45, Orca 51.1, AT-SPI 2.62.1, Mutter 51.1 and Speech Dispatcher 0.12.1.
The driver currently uses Fedora's `/usr/libexec` accessibility services and
`/usr/lib64/speech-dispatcher-modules/sd_espeak-ng`; other layouts need explicit
driver adaptation and qualification.

Run from the repository root:

```sh
python3 tests/screen-reader/session.py
```

Extra arguments are passed to Playwright. Missing dependencies or reader startup
failures fail the command. It does not install packages or silently skip tests.
`HOME` stays unchanged; the driver owns private XDG directories, D-Bus services
and a compositor process group. Speech is synthesized to ALSA's null device,
without using the user's desktop audio session. Electron selects the private
Xwayland display so native XTest input reaches the tested window. The inner
session clears Wayland input routing and selects AT-SPI's registry device for
Orca. With the qualified versions, the Wayland manager misses XTest keys and
direct X11 watching delivers keys without reliable Orca command grabs. Both
application input and native Orca commands must work. Accessibility
must be detected normally; no Chromium force-accessibility flag is used.

Each invocation retains its logs, speech records, AT-SPI trees, screenshot and
command result in a new `.artifacts/terminal-screen-reader/run-*` directory.
Set `ROVE_TEST_SCREEN_READER_ROOT` to choose another artifact parent. Temporary
runtime sockets use a short private directory under `/tmp`.

## Installed and packaged carriers

Run these sequentially after the source case, with prepared artifacts:

```sh
ROVE_TEST_SCREEN_READER_MANAGED=1 ROVE_TEST_RUNTIME=/absolute/path/to/runtime \
  python3 tests/screen-reader/session.py terminal.spec.ts

ROVE_TEST_EXECUTABLE=/absolute/path/to/portable/rove \
  python3 tests/screen-reader/session.py terminal.spec.ts

APPIMAGE_EXTRACT_AND_RUN=1 ROVE_TEST_EXECUTABLE=/absolute/path/to/Rove.AppImage \
  python3 tests/screen-reader/session.py terminal.spec.ts
```

The managed case creates an independent profile with the existing registry
fixture, closes the source launcher, and reopens the installed desktop before
the screen-reader assertions. Packaged cases run the selected executable with
an independent working directory. Each launch records its actual application
path, version and packaging status in `launches.json`; the version must match
the driver's desktop manifest. Ordinary installation can require registry
access. Keep these jobs separate from other Electron, packaging and network
qualification jobs.

## What the case proves

The test enables **Settings → Terminal → Screen reader support**, requires Orca
to announce the input name and new real PTY output, sends native Ctrl+Shift+F6
and Enter, and checks both DOM and AT-SPI focus. Page reconnection must retain the
terminal process and environment and announce subsequent output. No model request
may occur. Expected speech is never sent directly to Orca or its speech provider.

The same case enters Modules with native keys, searches the collection, and
checks actual announcements and AT-SPI focus for the enabled Terminal and an
available saved module. Enter moves to the module heading; Open terminal returns
to the retained shell input, and Escape returns focus to Modules. The saved module
is discovered from disk without running it. The workspace menu supplies terminal
shortcut help on the current source application.

The speech log proves announcements reach Orca's speech provider. It does not
qualify audible usability, braille, every module dialog, long-output reading,
native Wayland, other screen readers, or macOS/Windows. Existing DOM accessibility and terminal-key
passthrough scenarios remain useful separate regressions.

## Editor writing

`editor.spec.ts` runs the current source desktop in an independent profile. It
checks native title/content names, actual typing and local autosave, selected
text and bold formatting, table Tab navigation, and Orca's Insert+Shift+Up
read-selection command. Table Tab changes are also checked through real AT-SPI
selection ranges; automatic selection speech alone is not guaranteed for Tab.
Private suggested blocks have their own focused name and local undo without
writing the primary document. Ordinary Markdown has named focus and actual-file
autosave, and external changes are announced before keyboard comparison,
cancellation with focus restoration, and reviewed saving. The same run returns
to the native table document and switches English/Chinese without a crash or
content replacement. Missing provider output, console errors and page errors
fail the test. This is a scoped Linux workflow, not complete accessibility or
audible usability certification.
