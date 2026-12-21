# Multiple source editor panes

Status: implemented with scoped Linux acceptance. The complete three-layer
editor program and all forty requirements remain active and incomplete.

## Outcome

Two Markdown/source files can remain visible and editable, and the same file can
be opened in both panes. Each view retains its selection, reading position and
editing history. A file has one existing buffer, version guard, autosave queue,
external-conflict state and attachment owner. Showing it twice must not create
competing writers or copies of pending drafts.

The existing pane layout hosts native/native, native/source and source/source
pairs. The active pane owns the shared contextual toolbar. Explicit source-file
and tab opening targets that pane; native link following can reuse its visible
source companion. Explicit other-pane opening creates or selects its neighbor,
and closing either pane preserves the surviving view and underlying files.
Module/application restart restores the layout and each visible document.

## Implementation boundaries

Extend the original EditorController with retained CodeMirror views. The original
buffers and file services retain saving, observation, recovery, Agent proposals,
attachments and synchronization. CodeMirror transactions synchronize peer content
while mapping each view's selection and history; shared changes do not masquerade
as locally authored history entries. The original DocumentSession layout and
Client Store persist view metadata. No second runtime or file writer is added.

Per-pane CodeMirror states retain their own selections, undo and source/live/read
presentation. Shared file changes use upstream remote transactions to map peer
history without adding the sender's edit as a recipient's local undo event.
The original file identity owns every save, conflict and attachment import.
Optional pane metadata restores stable buffer IDs without rejecting older drafts.
Stale retained states are removed when their original buffer is replaced or closed.
PDF/reference portals share one original React owner across the visible views.

## Acceptance

Verify distinct files and same-file peers, real local bytes including BOM/mixed
line endings, peer changes and mapped undo, independent positions, manual drafts,
external changes/conflicts, reading protection, file navigation, closing either
side and module/application restart. Exercise native/source/source transitions,
images and references, contextual actions, EN/ZH dark/light narrow layouts and
original module/terminal workflows. Inspect rendered artifacts and preserve failed
runs and exact source/build boundaries. Domain/type, locale and original
Harness/API/Slot checks remain required. This increment does not complete the
other writing, library, performance, synchronization, publication or collaboration
requirements.

## Implementation and qualification checkpoints

- Build 01 passes all 558 editor domain cases after adding source-pane, hidden-tab,
  per-view mode, discard and reversed-slot restoration checks. Its first desktop
  run exposes a view selector acting on the previously focused pane; mode changes
  now explicitly activate their owning pane.
- Build 02 passes shared actual-file writes, interleaved undo/redo, distinct manual
  drafts, reading positions and module/application restart before reproducing a
  source-tab navigation defect. Returning from native content incorrectly reuses
  the other source pane. Explicit file/tab navigation now selects its intended
  source slot through the existing controller and layout. The link-race fixture
  is updated with the actual source-slot shape; stale-edit assertions remain.
- Build 03 passes both complete initial source and mixed-format desktop journeys
  in `source-panes-desktop-03.log`. Screenshot inspection nevertheless finds a
  clipped first heading after document-start navigation with a hidden BOM. The
  strengthened run 04 reproduces it; neither passing journey is a visual-quality
  completion claim.
- Build 04 uses the original CodeMirror scroll effect with an available-viewport
  leading margin at document start. The strengthened run 05 passes full heading
  visibility, same-file peer editing/undo/saving, distinct files, manual drafts,
  outside updates, conflict comparison/merge, independent PDF page controls,
  native references, native/source transitions, reversed slots, closing either
  side, module/application restart and Chinese/light narrow stacking. Actual
  original files, source bytes and PDF pixels are checked. The scoped run is in
  `.artifacts/source-panes-desktop-05.log`.

Every failed run remains in its numbered log and private output directory. Source
and compiled manifests are recorded separately for builds 01–06. This increment
does not establish long-document performance, all-platform input or complete
interoperability, synchronization, publication or collaboration acceptance.

## Final scoped qualification

Build 05 only replaces three newly introduced failure messages with the existing
localized stale-view message. Code review then restricts pending viewport mapping
to the file actually displayed by that pane: a change to a retained hidden file
must not map another file's pending reading position. That correction is build 06.

- All 558 editor domain cases pass on build 04 in `source-panes-domain-07.log`.
  All 30 affected final-source cases pass in `source-panes-domain-09.log`.
- All fourteen build-04 desktop regressions pass in
  `source-panes-regression-01.log`: link interaction/completion, mixed libraries,
  independent module blocks, PDF, both clipboard workflows, Markdown reading,
  references, resources, Agent selection, tables, mixed panes and source reading.
  The Agent case uses the existing deterministic fixture; no new cloud-model
  quality claim or local model inference is made.
- All six final build-06 desktop workflows pass in
  `source-panes-regression-02.log`: native pane layout, independent native panes,
  shared native panes, appearance controls, strengthened source panes and source
  reading. The new journey additionally checks actual TypeScript bytes, switching
  back to retained Markdown, independent PDF pages and release of PDF workers
  after both views leave the file. It retains all previous shared-file, distinct
  file, saving, undo, conflict, restart and narrow-layout assertions.
- Final renderer and scenario types pass in `source-panes-types-07.log` and
  `source-panes-scenario-final.log`. Host types pass in `source-panes-host-01.log`
  before the final Client-only error-copy and pending-viewport guards. Original
  locale/Harness/shell/API/Slot gates pass in the corresponding
  `source-panes-*-final.log` files.
- Four final-build screenshots under
  `.artifacts/source-panes-regression-run-02/source-panes-desktop-sourc-c054e-tive-navigation-and-restart/evidence/`
  are inspected: shared reading/writing, separate files, Chinese/light stacking
  and independent PDF pages. They show the complete first heading after the
  reproduced clipping correction.
- `.artifacts/source-panes-final-validation.json` records 231 matching scoped
  product inputs, 822 matching compiled outputs and seven terminal private desktop
  launchers with no owned processes remaining. Daily desktop settings and frozen
  release inputs are unchanged by this work.

This accepts the described two-pane increment, not every requirement in D17/D18
or any complete program layer. Wider view/input/accessibility behavior, direct
cross-format/window transfer, larger-document/library/media performance,
interoperability, sustainable retention, complete synchronization, publication and
collaboration remain work under the original objective.
