# Native editor input

Status: scoped Linux Xwayland/libpinyin input accepted. Broader input/platform
qualification and all three editor layers remain open.

Exercise the real operating-system input method rather than inserting completed
Chinese strings or dispatching synthetic composition events. Reuse the existing
private Linux desktop launcher and native XTest key transport. Run the installed
IBus/libpinyin engine with private XDG data and D-Bus; never replace the user's
input-method daemon, settings or learned dictionary.

## Required behavior

Native document prose, titles, structured blocks and Markdown writing must accept
composition, candidate commitment and cancellation without losing focus, stealing
Enter for another action, duplicating content or corrupting adjacent text. The
ordinary undo history and local autosave must retain the accepted text. Closing
and reopening the module/application must preserve exact saved content. Menus
and inline controls must not interrupt composition.

Record trusted browser composition events produced by actual native keys, actual
file bytes, reopened content and screenshots. Composition events are observations,
not an input injection mechanism. A completed Chinese string supplied through
Playwright's text insertion API is insufficient evidence for this requirement.

Start with Linux Xwayland, IBus/libpinyin and the source desktop. Extend coverage
to lists, tables, heading shortcuts, inline controls and candidate navigation.
Native Wayland, other input methods and macOS/Windows remain separate acceptance
work. Missing native dependencies fail the dedicated command instead of silently
skipping the scenario. No model inference or daily desktop configuration changes.

## Composition-aware controls

Native property renaming must ignore Enter/Escape while the browser reports an
active composition. The document switcher must leave candidate-navigation arrows
and composing Enter to the input method. Markdown property renaming must not exit
on composing Escape. These changes stay inside the existing React handlers; they
introduce no input framework, persistence owner or runtime.

Real Linux input can consume these keys as `Process`, so the expanded scenario
separately dispatches composing `keydown` events to exercise the component contract
used by other engines. Native property renaming and Markdown renaming do this
during actual libpinyin composition; the switcher checks its keyboard contract
before a native Chinese query. These supplemental events are not synthetic
composition and are not cross-platform input acceptance.

## Candidate-panel evidence

The dedicated driver owns the stock GTK panel as well as the IBus daemon. The
panel starts only after the actual engine query reports `libpinyin`. The current
machine lacks an installed panel executable; the run uses signature-verified
Fedora `ibus-panel` and `libdbusmenu` packages extracted under
`.artifacts/native-input-dependencies/`. No system packages or daily preferences
are changed. Only the owned IBus processes receive the extracted library path.

X11 window inspection identifies mapped IBus windows and ImageMagick captures
their real pixels. Window position, dimensions and private-screen bounds accompany
the candidate PNGs; separate renderer screenshots and caret/window coordinates
describe the edited surface. Renderer screenshots cannot include the external
GTK popup. Alternative-candidate selection must change the locally saved character,
not merely its highlight. Narrow Chinese/light input also exercises the panel.

## Initial Linux evidence

`native-editor-input-desktop-04.log` passes the first complete journey on the
unchanged spec-258 product build 04. Real libpinyin input commits `你好` into native
prose, supports native-key undo/redo and cancels a subsequent composition without
changing the final saved prose. It replaces the title with `中文`, writes `中文`
into live Markdown, closes the application and verifies both visible documents
and exact saved text after reopening. Screenshots show underlined preedit and
reopened Markdown. No page errors were recorded.

The final event record contains four trusted composition starts and trusted
Chinese composition updates. This Electron build reports `isTrusted: false` on
the corresponding composition-end events, including a plain title input. Those
flags remain in the evidence; they are not rewritten. The acceptance combines
native key transport, the verified active engine, trusted start/update events,
committed document values and actual saved-file reads.

Attempts 01/02 rejected the engine-selection command's nonzero exit even though
the live engine query reported `libpinyin`. The driver now uses that authoritative
query and records the selection exit code. Attempt 03 reached and saved all three
surfaces, then failed an overstrict trusted-end assertion. The corrected test
retains the observed end-event flags and separately requires native trusted
start/update and actual committed content. All failed logs are preserved.

Artifacts for the passing journey are under
`.artifacts/editor-input-method/run-0er8rel2/`; the dedicated driver and workflow
are documented in [the input-method README](../tests/input-method/README.md).
The initial isolated run disables the IBus panel, so that checkpoint does not
qualify candidate popup placement or alternative-candidate selection. Lists,
tables, shortcuts, inline controls and Chinese/light/narrow input were still open
at that checkpoint. No product input behavior changed in the initial run; the
expanded qualification below includes the three control fixes.

## Expanded Linux acceptance

`native-editor-input-desktop-16.log` passes all three final native journeys on
`native-editor-input-build-01.log`. Artifacts are under
`.artifacts/editor-input-method/run-9akvxruk/`. The unchanged build includes the
three composition guards; later changes affect tests and documentation only.

- Real libpinyin prose commitment/cancellation, native undo/redo, title editing,
  live Markdown, actual local saves and visible application restart pass.
- The native candidate panel shows `是`, Down selects `时`, and Space commits
  `时` to the actual document. Chinese/light input in a 520-by-780 app window
  commits additional `你好` and saves `时你好`. Candidate windows remain inside
  the private 1440-by-1000 screen. Recorded wide/narrow popup origins are within
  1.5 pixels horizontally and 1 pixel vertically of the caret's lower edge after
  adding the actual native content-window origin. Separate native panel and
  renderer screenshots were inspected; multi-monitor/scale placement is unqualified.
- Native heading shortcuts, list continuation, table cells/Tab, property names
  and values, the switcher query, Markdown visual table cells/Tab/cancellation and
  Markdown property renaming pass. Supplemental composing keys exercise the
  handler contracts described above. Exact JSON blocks/properties and quoted
  Chinese YAML keys survive restart; reopened headings, lists and both native
  and Markdown table contents are visibly asserted. Dark/wide and Chinese/light
  narrow screenshots were inspected.

The three records contain 18 trusted composition starts and 125 trusted updates,
with no recorded page errors. All 18 composition ends retain Electron's observed
`isTrusted: false` flag. Four supplemental untrusted keydowns remain identifiable
in the structured record. Private portal, AT-SPI and desktop teardown warnings
remain in the logs; this is not an assertion of warning-free system output.

`native-editor-input-regressions-01.log` passes all eight affected writing,
document-library, reusable-properties, Markdown-metadata and Markdown-table desktop
cases against build 01. Renderer types and final scenario types pass in
`native-editor-input-renderer-types-01.log` and `native-editor-input-types-06.log`.
The original i18n, generated API, Slots, Harness and shell gates plus Slot tests
pass in their `native-editor-input-*-01.log` files. The 399-test editor-domain run
belongs to spec 258's prior source boundary; it was not rerun or relabeled for
these three UI-handler guards.

Retained unsuccessful attempts explain the evidence boundaries:

- 05–10 resolve the missing panel executable/libraries and daemon-managed startup;
  12 first proves actual alternative-candidate selection after explicit panel ownership.
- 11 reproduces the native property field disappearing on composing Enter before
  the handler fixes. The saved event record distinguishes actual composition
  from its supplemental composing keydown.
- 13 passes the first two cases and reaches Markdown property renaming, then
  fails a fixture expecting an unquoted Chinese YAML key. The valid serializer
  is unchanged; 14 passes the corrected structured fixture.
- 15 fails an unsupported whole-root screenshot in the rootless Xwayland test
  display and a reopened-content assertion bound to the old page. The helper
  now captures the real popup window, screen geometry and separate editor/caret
  evidence. Restart assertions locate the new page. These are fixture changes;
  all three final cases pass together in 16 against unchanged build 01.

The expanded validation and owned-process audit are
`.artifacts/native-editor-input-expanded-validation.json` and
`.artifacts/native-editor-input-expanded-process-audit.json`. The original initial
manifest remains unchanged. Signature/digest verification for the three extracted
distribution packages is retained in `native-editor-input-dependencies.log`.

## Remaining acceptance

Native Wayland, other engines and languages, macOS/Windows, multi-monitor/scaled
candidate placement and more composition/shortcut combinations remain unqualified.
The narrow screenshots expose the limited writing space when a 520-pixel app
still contains two side-by-side modules; they do not establish finished narrow-pane
usability. Accessibility, long-document/mixed-library performance, sustained-use
storage, retention/cleanup, broader interoperability, expanded APIs, publication,
synchronization and collaboration remain open under specs 199/200. This increment
does not complete the three-layer editor program.
