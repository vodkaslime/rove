# Actual screen-reader writing workflows

Status: scoped Linux workflows and affected regressions verified.

This closes the concrete editor accessibility acceptance gap identified by
[the forty-requirement audit](392-editor-program-current-build-audit.md). It keeps
the original D01–D19, K01–K12 and A01–A09 scope; this is a cross-cutting quality
check, not another editor feature or replacement runtime.

The existing private Linux screen-reader driver owns Mutter/Xwayland, AT-SPI,
Orca and Speech Dispatcher. Native keyboard chords go through the existing XTest
helper. Tests inspect real AT-SPI focus and Orca's actual speech-provider output,
alongside the rendered editor and actual local files. They never send expected
utterances directly to Orca or force Chromium accessibility mode. Synthesized
audio goes to ALSA null, preserving the user's desktop audio session.

## Workflows being qualified

- Native title-to-content navigation and a meaningful focused-editor name.
- Native text entry, actual-file autosave and save announcements.
- Keyboard passage selection/formatting and table-cell navigation.
- Library navigation into ordinary Markdown, meaningful input focus and autosave.
- External-change announcements and keyboard review of both retained versions.
- Live English/Chinese naming without replacing document bytes or editing owners.
- Original Terminal/Modules screen-reader behavior remains a regression.

## Reproduced defect and correction

The baseline actual Orca run announces only `entry` and `opens listbox` when
entering native content. The independent AT-SPI tree shows **Document content**
on a nonfocused outer section, while the focused editable entry has an empty
name. The existing visible UI and ordinary role queries did not catch this.

`DocumentAccessibleName` now uses BlockNote's public context setter to put the
existing localized label on the actual contenteditable element. Its functional
update retains the original suggestion menu's expanded/controls/active-descendant
attributes. The name follows locale changes without replacing the editor,
selection, history or document. Primary documents and private block suggestions
use the same small presentation component; their respective names are **Document
content** and **Suggested blocks**. No new locale keys or persistence are needed.

Two later failures exposed real lifecycle defects. The Markdown conflict dialog
was removed without restoring the keyboard opener. Its original modal effect now
closes the dialog and returns focus to a still-connected opener on cleanup.
Returning to a retained native document after table interaction also reproduced
a `domAtPos` crash: upstream table handles read the retained selection before the
ProseMirror view remounted. `DocumentTableHandles` subscribes to BlockNote's public
mount/unmount events and renders the original handles only while that view exists.
Both primary documents and private suggestions use it. It does not recreate the
editor or replace its saved state, transactions or undo owner.

The private driver required a separate correction. Orca inherited Mutter's
Wayland input manager while Electron received XTest keys through Xwayland. The
reader saw accessibility events but missed keyboard context. Clearing Wayland
routing restores native selection speech; AT-SPI's registry input device is also
needed for the tested version pair to dispatch Orca command grabs correctly.
Tests now inspect real selection ranges and use native Insert+Shift+Up to read
the selected table cell. The failed direct-X11 command attempts are retained;
no utterances were injected and no product announcement was added to mask them.

Build 03 passes the complete editor workflow: twelve recorded actions, including
private writing/undo, exact autosaves, comparison cancellation/focus, reviewed
saving, table-document reopening and Chinese naming. Build 04 passes the same
workflow with explicit console-error and reopened-title assertions. The existing
Terminal case then failed an obsolete lowercase `available` expectation against
the actual `Available` label; this is a test-only correction. Exact final results
and build relationships are recorded with the final receipt below.

## Evidence boundary

The initial failure and every subsequent run remain in
`.artifacts/editor-screen-reader/`, with distinct private profiles and retained
speech logs, AT-SPI snapshots, screenshots and process results. A DOM label alone
does not establish successful screen-reader use.

- The baseline reproduces the unnamed native entry. Run 01 fixes that name but
  exposes missing selection speech. Runs 02–05 isolate input routing and command
  delivery; run 05 reaches Markdown and exposes an incorrect test expectation
  (`Saved locally` versus the source editor's actual `File saved.`).
- Run 06 fixes a test selector that mistakenly looked for an upstream BlockNote
  label in the Rove dictionary. Run 07 then reproduces real comparison-focus loss.
- Runs 08 and 09 reproduce the retained-table `domAtPos` crash. Run 09 retains the
  actual caught console/Slot error; ordinary `pageerror` alone misses it.
- Run 10 passes the complete editor workflow on build 03. Run 11 passes the
  strengthened editor workflow on build 04 and fails only the old Terminal
  label-case expectation. Run 12 passes the corrected original Terminal workflow.
- Eight affected desktop workflows pass together in
  `.artifacts/editor-accessibility-regression-01.log`: native writing, slash-menu
  insertion, block operations, structured clipboard/images, visual tables,
  search/replace, retained tabs/caret/undo, rich private suggestions across clients,
  and ordinary Markdown saving/external-change/recovery. The eight workflows
  span four scenario files; this list names covered behaviors, not extra tests.
- All ten original engineering gates pass in
  `.artifacts/continuous-presentation-gates-119.json`. Focused scenario types pass.
  Builds 03–06 have identical 1,192 compiled outputs; later build-input changes
  concern test/driver documentation and the separately qualified media corpus.

The final artifact receipt is `.artifacts/editor-accessibility-progress.json`.
All 4,018 previously preserved evidence files are checked without modification.

This work qualifies the documented Linux/Xwayland/Orca routes. It does not claim
audible pronunciation or a usability study with blind users, braille, all editor
dialogs, other screen readers, native Wayland, macOS or Windows. Those distinctions
must remain explicit. Sustained mixed-media performance is a separate required
quality check; passing this work alone cannot complete the three-layer program.
