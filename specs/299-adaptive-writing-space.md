# Writing space beside other modules

Date: 2026-12-14. Status: implemented with scoped final-build Linux qualification;
the complete three-layer program remains active and incomplete.

Continue the daily writing layer of the original forty-requirement program.
The previous desktop screenshots leave approximately a third of a half-width
editor occupied by navigation. The existing 640px overlay threshold does not
cover an ordinary editor beside Terminal, and it ignores the number of writing
panes. The unchanged previous build fails the strengthened actual-desktop check
in `writing-room-baseline-01.log`; its screenshot and trace remain available.

## Interaction

- Keep the existing 208px library docked when one writing pane can retain at
  least 600px, or each of two writing panes can retain at least 480px. Otherwise,
  the existing library button opens the existing dismissible overlay. Opening
  navigation consumes no additional writing width.
- Use one measured decision for behavior and CSS. Measure before initial paint
  and re-evaluate when the number of writing panes changes, without remounting
  the editors, replacing their histories or rewriting saved documents.
- Preserve the user's docked-library visibility choice when docking temporarily
  measures a hidden module or the available space changes. If a resize hides
  the focused library, return focus to its visible toggle in either direction.
- Choosing a document in the overlay closes it and returns focus to the actual
  destination pane. A source editor earlier in DOM order must not steal focus
  from another native or source destination.
- Creating a native or Markdown note from the selected folder closes compact
  navigation after success and focuses the new writing surface. Failed creation
  retains the current note and folder controls for retry.
- During an existing native/Markdown content drag, entering the library button
  reveals the overlay without focusing its search box or replacing the source
  selection. The original drag owner must recognize and validate the live drag;
  a MIME payload alone cannot open it. Original destination preparation, review,
  files, attachments and undo remain responsible for the transfer. Entering review
  closes the overlay; Escape also dismisses navigation opened during a drag.
- Keep existing search, filters, menus, file organization, keyboard switching,
  outside dismissal and EN/ZH appearance. This is ordinary adaptive navigation;
  it adds no mode, toolbar, persistence schema or runtime.

## Qualification

Strengthen the existing actual-desktop library journey rather than replacing
its original content, filter, menu, save, undo or restart assertions. Cover the
ordinary half-width editor, unchanged writing width with the overlay open,
wide/narrow transitions, native and source destination focus, synchronized source
panes, exact local files and undo, retained docked visibility, module/app restart,
and Chinese/light layout. Inspect the actual writing screenshots beside Terminal
and in mixed panes. Run affected navigation, creation, settings, panes and reading
regressions on identified product builds. A layout failure or test adaptation
must keep its original evidence and explicit boundary.

All forty requirements remain in specs 199/200. This increment does not complete
the full three-layer program, wider writing/interoperability, large-library or
media-heavy performance, retention, sync, publication or collaboration.

## Development evidence and failures

Build 01 passes the strengthened library journey, including half-width writing,
mixed/native/source destination focus, saved files, undo and restart. Build 02
adds compact library reveal during original content drags. Its first drag journey
stops before the new drag: the test observes the old docked library immediately
after resizing, then attempts to click a row after responsive navigation hides
it. The scenario now waits for the visible compact state before opening it.

Build 03 adds immediate native/Markdown creation focus and dismissal. The broad
eleven-workflow run passes eight cases and retains three failures:

- The new native-creation step leaves an extra tab open. The existing two-tab
  keyboard assertion consequently reaches that note instead of Markdown. The
  scenario now explicitly closes the created note after verifying its actual
  local bytes, then retains the original keyboard assertions.
- The actual compact native drag transfers and undoes correctly, but Escape
  cancellation leaves its revealed library open. Native drag cancellation does
  not guarantee a DOM keydown event. Build 04 delegates reveal disposal to the
  existing DocumentDrag cancellation/dragend lifecycle; destination preparation
  retains the reveal until validation and review finish. It adds no second drag
  owner or transferred content payload.
- The source-reading case reports a wheel operation that leaves `scrollTop` at
  zero. The original scroll assertion remains unchanged. An isolated instrumented
  run on the same compiled build 03 passes the complete journey, including
  restart, outside edits, fonts and resizing. That probe does not reproduce or
  establish the cause of the earlier wheel miss. Its trace, event record and
  source remain in `.artifacts`; its temporary executable test is removed.

## Final build-04 evidence

`writing-room-regression-02.log` passes all eleven actual Linux desktop workflows:
library layout, pane layout, independent native panes, native reading, shared
native panes, appearance, library content drops, immediate Markdown creation,
mixed panes, source panes and source reading. The strengthened original drag
journey covers compact reveal, native/Markdown destinations, actual media, exact
undo, Escape cancellation and refusal of a fabricated MIME payload. The library
journey covers ordinary writing beside Terminal, mixed panes, new-note autofocus
and local bytes, correct destination focus, reverse resize focus, retained docked
visibility and restart. All tested scenario hashes stayed unchanged during the
run, as recorded in `writing-room-regression-provenance-02.json`.

The unchanged source-reading journey passes on build 04. This does not establish
the cause of the earlier build-03 wheel miss or prove that it was fixed. Its
original failure, the passing build-03 instrumented probe and that unresolved
observation remain part of this checkpoint.

- Final renderer types (`writing-room-renderer-types-04.log`) and scenario types
  (`writing-room-scenario-types-05.log`) pass. The scenario configuration explicitly
  includes the earlier Markdown link-authoring test.
- All original final-build Harness, shell, API, Client Slot, Slot-test and locale
  gates pass (`writing-room-*-04.log`). The integrity checks retain 5,099 original
  Harness files and 2,702 English/Chinese messages across 278 owned source files.
- `writing-room-domain-03.log` passes 49 affected domain cases on build-03 source.
  That result precedes the final DOM drag-cancellation/reveal-disposal correction;
  it is not relabeled as a build-04 domain run. Final desktop cases exercise the
  corrected original drag lifecycle directly.
- `writing-room-inputs-04.json` records 247 product inputs and
  `writing-room-compiled-04.json` records 830 compiled files. The only four product
  files changed from writing-response build 03 are `document-panel.tsx`,
  `document.module.css`, `document-library.tsx` and `document-drag.tsx`.
- Four final screenshots were inspected: `00-writing-beside-terminal.png`,
  `04-mixed-writing-space.png` and `03-library-chinese-light.png` under
  `.artifacts/library-layout-desktop-QDGBGy`, plus `04-compact-drag-library.png`
  under the final regression's library-content-drop evidence. They demonstrate
  writing width and usable compact navigation, not complete visual or accessibility
  parity. Source line numbers, tab-title truncation and broader writing quality
  remain separate work.

Earlier failures retain their original logs and traces. Fixed-name evidence from
the final regression is retained in `writing-room-regression-evidence-02`; the
runner restores prior evidence afterward. `writing-room-final-validation.json`
records source/build hashes, all forty requirements, terminal launcher results
and owned-process cleanup. The six private launchers comprise three retained
failed runs and three successful runs; no daily profile or model settings changed.
Scoped Linux success does not complete cross-platform input, interoperability,
sustained use, retention, sync, publication or collaboration.
