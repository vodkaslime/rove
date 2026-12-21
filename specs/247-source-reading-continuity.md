# Source reading continuity

Status: scoped build-09 Linux acceptance complete; the full editor program is incomplete.

## Problem and scope

Spec 246 retained source reading positions only during the controller lifetime.
After restarting the app, a long Markdown or source file returned to its caret,
even when the user had scrolled to a different passage. This increment extends
D18 with durable, per-buffer reading positions through the original draft store.
The full three-layer program in spec 199 remains incomplete.

## Design

- Persist a visible source offset and small viewport margins alongside each
  existing draft. Do not serialize private CodeMirror effect internals.
- Original CodeMirror change mapping, scroll effects and deferred navigation
  retain ownership. Source positions remain independent of the selection.
- Capture scroll at most once per 500 ms, and flush on navigation, detach,
  original window-close flush, module shutdown and disposal before dispatch is
  disabled. Presentation capture remains independent of automatic file saving.
- Old drafts remain valid. Ignore invalid optional position metadata, clamp
  stale positions, and preserve source recovery, exact bytes and original undo.
- A reading-only update cannot trigger a file save or alter its revision.
  Manual-save preferences retain their existing meaning.
- Reconfigure font/layout through the existing settings path and retain the
  current source anchor. Hidden buffers map external edits independently.
- Initialize localized phrases before attaching the view. Original CodeMirror
  phrase changes invoke `setState`, destroying pending scroll requests; later
  locale changes capture and restore after this original redraw. Reapplying an
  identical phrase dictionary is a no-op.
- Original navigation distinguishes an outside scroll from browser anchoring
  during changes to pane dimensions or content height. Those geometry changes
  retain the existing pending target; explicit wheel/touch/pointer/key input
  still cancels it immediately. No separate scroll implementation is introduced.

## Acceptance

Require unit coverage for compatibility, original mapping/undo, hidden external
updates, restart and manual-save behavior. The disposable Linux desktop journey
must exercise two files, reading away from the caret, saved scroll before
shutdown, module disable/re-enable, app restart, font and width changes, exact
source bytes and real undo. Inspect screenshots and retain failed attempts.

No claim of full Notion/Obsidian parity, cross-platform or real OS IME quality,
sync/collaboration, or arbitrary semantic relocation after rewritten source.

## Evidence and failure record

Final build 09:

- `.artifacts/source-reading-tests-09.log`: all 330 editor tests pass.
- `.artifacts/source-reading-build-09.log`: the original desktop build passes.
- `.artifacts/source-reading-gates-09.log`: modified-scenario, renderer and Host
  types, locales, original Harness/shell integrity, API/Slots freshness and all
  three Slot tests pass in the final build.
- `.artifacts/source-reading-final-09.log`: all seven final-build desktop cases
  pass in one serial run: native reading, built-in settings, independent editor
  modules, both Markdown file journeys, multiline media, and source continuity.
- All nine recovery cases passed in the earlier build-04 serial run, including
  immediate close/quit writes, permission failure/retry, refusing close when both
  stores fail, and actual renderer/whole-instance termination. Thus all sixteen
  affected cases have passing evidence across build 04 and the final build-09
  rerun; this is not a single final-build sixteen-case result.
- Final screenshots in `.artifacts/source-reading-desktop/` were inspected:
  restart, actual 750px width, 520px Chinese/light split view and maximized view.
  The reading paragraph survives each transition while the caret remains
  independent. Actual BOM/CRLF file bytes, normal undo and errors are checked in
  the journey and recorded in `evidence.json`. Page/console errors are empty.

The 750px screenshot also shows a wrapping shell diagnostic label. This increment
does not establish general narrow-window shell polish; that layout gap remains.

Earlier checkpoints:

- `.artifacts/source-reading-tests-04.log`: 330/330 editor tests pass, including
  three new cases for malformed/legacy metadata, original history mapping and
  real controller storage, hidden outside changes and manual drafts.
- `.artifacts/source-reading-build-04.log`: original desktop build passes.
- `.artifacts/source-reading-types-04.log`: modified scenario and unit types pass.
- `.artifacts/source-reading-gates-04.log`: command sequence completes with
  renderer/Host types, locales, original Harness/shell integrity, API and Slot
  freshness, plus all three Slot tests passing.
- `.artifacts/source-reading-desktop-05.log`: complete build-04 Linux journey
  passes in a disposable private desktop/profile/workspace. Actual source bytes,
  automatic save and undo, two separate file positions, caret independence,
  module/app restart, immediate-close capture, outside prefix insertion, external
  font configuration and Chinese/light presentation are covered. Three initial
  screenshots were inspected; the width check was then strengthened to explicitly
  lower the native window minimum and assert a real 750px content area. A fourth
  screenshot now covers a maximized editor in the 520px window.

Failed attempts are retained:

1. Attempt 01 searched a `.txt` file in the document library, which indexes
   native/Markdown documents. The scenario now uses the existing file browser
   for ordinary source files. This is a fixture correction, not an added library
   format claim.
2. Attempt 02 stored reading metadata but rendered the beginning after restart.
   Diagnostic builds 02/03 established that original phrase reconfiguration calls
   `setState`, dropping the initial scroll request. The final product fixes effect
   ordering and restores a later language switch through original scroll effects.
3. Window-close flush did not capture the final scroll before the persistence
   timer. The existing `flushAll` boundary now captures it even in manual mode.
4. Attempt 04's diagnostic run also exposed a test timing collision between a
   pending caret scroll and direct DOM scrolling. The reading fixture now uses
   actual mouse wheel input; immediate close still tests a final DOM scroll.
   Arbitrary programmatic scroll during unsettled selection navigation remains
   outside this acceptance claim.
5. The build-04 serial run passed 14/16 cases. Native reading failed while its
   fixture constructed a `ClipboardItem` with no MIME types; filter empty items
   before backing up the clipboard, retaining the actual copy assertion. The
   strengthened source journey failed on pane maximization, which reset reading
   to the beginning. Records remain in `source-reading-regressions-04.log`,
   `source-reading-desktop-regression-04` and
   `document-reading-source-build04-failure`.
6. Making phrase reconfiguration idempotent in build 05 did not by itself fix
   maximization. Six related final-build desktop cases passed, but source reading
   exposed both a fixture sampling the paragraph before wheel delivery and the
   continuing maximize failure. The fixture now waits for actual wheel movement;
   the two repeated failures and build-05 screenshots remain.
7. Diagnostic builds 06/07 identified the remaining cancellation: after a locale
   redraw, browser anchoring changed scrollTop while content height changed from
   118549 to 120945 pixels at an unchanged pane width. The pending target was
   cancelled before the later maximize resize. Width/height-only checks were
   insufficient. Build 08 also tracks content height through the original
   navigation plugin, and the complete strengthened journey passes, retaining the
   same text anchor after maximization. Final build 09 removes diagnostic logging.

Attempt logs and `source-reading-desktop-attempt-01` through `-04` retain the
early screenshots/data; later build-05 and diagnostic-06/07 directories retain
the expanded failures. All diagnostic console output is removed in build 09.

This increment persists visible text anchors. When coordinate conversion cannot
find text (for example inside an oversized replacement widget), the original
in-memory snapshot and last durable text anchor remain the fallback. Exact
within-media offsets, general non-text selection, crash timing inside the 500ms
capture window, wider platforms and sustained storage/performance qualification
remain open. No model inference ran and no daily profile was modified.
