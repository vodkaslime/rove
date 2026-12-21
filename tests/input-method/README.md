# Native editor input

Build with `pnpm desktop:build`, then run from the repository root:

```sh
python3 tests/input-method/session.py
```

This dedicated test uses the existing private Mutter/Xwayland desktop launcher,
IBus, its GTK candidate panel, the installed libpinyin engine, `gsettings`, Python
3, ImageMagick's `import` executable and the X11/XTest shared libraries. It requires
those dependencies and fails if they are absent.
It does not install packages or change the user's input method, learned
dictionary or desktop profile. The original `HOME` remains unchanged; private
XDG locations, a private D-Bus session and the owned IBus address isolate state.

The default panel executable is `/usr/libexec/ibus-ui-gtk3`. A separately extracted
distribution package can be used without installing it or changing the desktop:

```sh
ROVE_TEST_IBUS_PANEL=/absolute/path/to/usr/libexec/ibus-ui-gtk3 \
ROVE_TEST_IBUS_LIBRARY_PATH=/absolute/path/to/usr/lib64 \
python3 tests/input-method/session.py
```

The library override applies only to the owned daemon and panel processes. Verify
any extracted distribution packages before use. The driver starts the panel after
the live engine query confirms `libpinyin` and cleans up both processes on exit.
Playwright filters are forwarded, for example
`python3 tests/input-method/session.py --grep 'native structured blocks'`.

The script retains evidence in `.artifacts/editor-input-method/run-*`. It sends
native Latin key events through XTest, observes the resulting trusted browser
composition events, commits or cancels actual pinyin composition and reads saved
document/Markdown bytes. Reopening the app checks visible content as well as files.
No precomposed Chinese text is injected and no synthetic composition events are
dispatched. Separate supplemental composing `keydown` checks cover Enter,
Escape and ArrowDown handlers that Linux IBus can mask with its `Process` key.
Those checks are not native evidence for another operating system or engine.
No model inference is used.

The `.native.ts` scenarios are separate from the ordinary desktop test match.
They cover prose, titles, Markdown, heading shortcuts, lists, native/Markdown
tables, metadata, document switching, undo/redo, cancellation and automatic local
saves. Actual external candidate-panel PNGs accompany alternative selection;
renderer screenshots alone cannot capture a separate GTK window. The evidence
includes popup/screen geometry plus separate caret and native content-window
coordinates. Captures stay within the private display; no whole desktop or daily
session screenshot is required. The evidence
retains the browser's original trust flags, including this Electron version's
untrusted composition-end events following trusted native start/update events.
Other engines, native Wayland and other operating systems remain explicit work
in [spec 259](../../specs/259-native-editor-input.md).
