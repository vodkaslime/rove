# Drag content to a library document

Date: 2026-12-14. Status: scoped Linux acceptance complete. The complete
three-layer document-editor program remains active and incomplete.

## User outcome

Drag native block handles or a Markdown text selection onto another document in
the existing library. The highlighted row and move/copy feedback identify the
destination. Dropping opens the original transfer review with that destination
already selected and its conversion preview prepared. The user can change the
destination or insertion position, inspect formatting changes, confirm, or cancel.
Holding Control, Command or Alt requests a copy, following the existing native
drag behavior. No content is removed on drop or cancellation.

The library accepts all four native/Markdown source/destination combinations.
Markdown selections expand to complete authored blocks, including attached block
identities; the preview shows the actual expanded content. Original source bytes,
line endings, links, assets, transfer history and undo retain their existing owners.
Explicit manual-save drafts are never silently saved to make a drop succeed.

## Integration and lifetime

`DocumentDrag` registers the existing library and CodeMirror surfaces alongside
its native canvases. An opaque in-memory token identifies a same-session drag;
document bytes and revision guards are not trusted from drag payloads. Window
capture consumes accepted, refused and stale library drops before upstream source
deletion. Ordinary dragging within the same editor remains owned by its upstream
library. Hidden, busy, selection-mode and same-source library rows are not targets.

The original Markdown transfer preparation is deferred until a valid drop, using
the selection captured at drag start. Capture checks retain immutable document,
revision and selection identity inside original file locks. Starting another drag
while busy is refused; acquiring the transfer's own lock does not invalidate its
existing capture. Real Chromium selection drags can originate at a Text node.

`BlockTransferDialog` reuses its original conversion leases, position picker,
destination preview, filesystem checks and transfer journal. Its optional initial
destination replaces the initial search list with a compact summary and **Change
destination**. Source availability is checked during preparation and application.
Module retirement disposes the original registrations and outstanding preparation;
no new runtime, filesystem owner or synchronization protocol is introduced.

## Acceptance

- Actual mouse drags for native handles and Markdown selections, for all four
  format pairs and both copy/move. No synthetic drag event substitutes for input.
- Preselected destinations, complete-paragraph expansion, visible media, changing
  destinations, cancellation, exact file checks and explicit confirmation.
- Original image bytes and reference repair; complete undo/redo and restart.
- Changed sources and destinations, invalid drops, Escape, manual-save drafts,
  original undo and recovery. Existing native pane drops and menu transfers must
  continue working.
- EN/dark and Chinese/light/narrow rendered controls, focus return, screenshots,
  relevant domain/desktop/type/locale and original integration checks.

## Remaining boundaries

This increment does not implement direct inline native/Markdown or cross-window
drops, pointer-triggered opening of a collapsed library, cross-format keyboard
history unification, general drag interoperability or complete editor parity.
The existing direct native pane path stays available. Format conversion continues
to disclose its original limits; the library path requires an explicit review.

## Retained failures

1. Desktop runs 01–02 reach the native cases but cannot mark a Markdown drop
   target. Actual event evidence identifies a Text-node drag origin; the source
   registration now resolves that node's parent element.
2. Build-02 desktop run 03 reaches Markdown conversion and its media preview but
   refuses application. A newly shared check included `busy`, which the original
   write guard sets during its own transfer. Busy admission remains at capture;
   immutable selection/version checks remain valid inside the original lock.
   The domain capture test now exercises this distinction through `guardFileEdits`.
3. The initial renderer type check preceded generated locale output for the new
   label. The post-build renderer and scenario checks pass at that boundary.
4. Desktop run 04 uses an ambiguous native `[data-id]` locator: upstream renders
   that attribute on two wrappers. The fixture now targets the actual block
   content; run 05 passes the complete initial journey on build 03.
5. Expanded run 06 passes same-source dragging and module re-enable but fails its
   final wide-window library entry. Re-enabling the module had restored a split
   layout, while the fixture still assumed a maximized editor and immediately
   clicked during responsive resizing. The fixture now establishes actual wide
   pane geometry and settled layout. It retains real 520-pixel review and adds
   submission/undo there rather than only checking presentation.

## Verification and boundaries

- `library-drop-domain-02.log`: all 51 affected domain/Host cases pass, including
  the two added deferred-capture cases, original lock behavior, manual drafts,
  selection/version refusal, BOM/CRLF, transfer media and killed-Host recovery.
  This is a targeted run, not a new full-editor-suite result.
- `library-drop-desktop-06.log`: all nine existing affected desktop cases pass
  on build 03. These cover menu transfers and placement, native pane dragging,
  original block transfer recovery, both Markdown clipboard journeys, both
  Markdown file/saving/conflict journeys, and actual Nautilus media/file drops.
  The expanded new journey fails at the resize assumption recorded above.
- Final build 04 differs from build 03 only in `document-drag.tsx`: high-frequency
  drag checks read the immutable original buffer snapshot instead of cloning its
  whole document. This removes unnecessary work without claiming a measured
  long-document drag latency target.
- `library-drop-desktop-07.log`: all four final-build cases pass in one serial
  run: both mixed-format menu/placement journeys, original native pane dragging,
  and the complete expanded library-drop journey. Ten unique affected workflows
  have passing evidence across builds 03–04; this is not a final-build rerun of
  every earlier case.
- The final new journey exercises all four format pairs and both copy/move,
  actual source and Live Markdown drags, partial selection expansion, in-editor
  Markdown dragging/undo, changed destinations, source changes during dragging,
  Escape, invalid targets, manual drafts, exact media/reference/undo/redo,
  module/application restart, focus return and Chinese/light/narrow commit/undo.
  Native, partial-Markdown and Chinese/narrow preview screenshots from run 07
  were visually inspected. Both application launches have no page errors.
- Final renderer/scenario types and i18n/Harness/shell/API/Slot gates pass in
  `library-drop-check-*-04.log`. Host types pass in `library-drop-host-types-01.log`;
  Host/domain product source is unchanged. All 2,669 EN/ZH messages pass the
  shared checker. The pre-existing large-chunk build warning remains.
- `library-drop-inputs-04.json` and `library-drop-compiled-04.json` record 226
  scoped product-input hashes and 744 compiled files, all matching after the
  final run. `library-drop-process-audit-01.json` records seven terminal private
  desktop launchers and no owned processes, including recorded killed Hosts.
  Daily profiles, frozen releases and model settings were not changed.
- `library-drop-verification-01.json` consolidates the exact evidence boundaries.

These results qualify this library route. Inline cross-format/cross-window
dragging, collapsed-library reveal, broader writing quality, interoperability,
performance, retention, synchronization, publication and collaboration remain
open under the original three-layer objective.
