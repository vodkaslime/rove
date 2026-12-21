# Direct cross-format canvas drops

Date: 2026-12-14. Status: scoped Linux implementation and acceptance complete;
the full three-layer editor program remains incomplete.

Continue D05/D06/D17 of the complete three-layer editor program. Native block
handles and Markdown selections can be dropped directly into another visible
document, with a single insertion marker at an actual block boundary. Ordinary
content transfers immediately. Conversions that change layout, interactive
behavior or unsupported content use the existing transfer review at the captured
destination and position. Copy modifiers, cancellation, stale targets and
read-only destinations must never fall through to upstream source deletion.

Use the original controller's per-pane view, exact raw source and save owner.
Do not activate a destination while locating it: doing so invalidates a selection
in another source pane. Retain BOM, mixed line endings, complete Markdown blocks,
frontmatter, reference markers and attachment identities. Same-editor source
dragging remains CodeMirror-owned; separate views of the same source file require
an explicit supported operation rather than an accidental cross-file write.

Reuse the maintained conversion, original attachment preparation, guarded Host
planner, recoverable transfer journal and existing undo/redo owners. Review and
direct dropping share preparation. Module disposal must release preparation and
stop pending focus or feedback. Only one presentation owner renders the global
marker and transfer notice across the visible panes.

Acceptance requires meaningful domain coverage and actual desktop pointer
journeys: native to Markdown, Markdown to native, separate Markdown files;
before/after placement and nested/empty native destinations; copy/move, assets,
links and exact-file undo/redo; lossy review/cancellation; stale/read-only/manual
draft refusal; source/native navigation, module/app restart; EN/dark and
ZH/light/narrow presentation. Regress native and library drops, reviewed transfers
and the affected source-pane workflows. Record source/build boundaries and retain
failed runs. No complete layer, cross-window dragging, broad platform quality,
performance, synchronization, publication or collaboration is accepted here.

## Implementation and observed defects

The original controller now locates raw Markdown passage boundaries in a chosen
pane without changing focus. Selection capture uses the same complete-block
parser, preserving technical blocks and excluding frontmatter. A partial-text
selection that expands to complete blocks receives review before any write.
Ordinary native paragraphs, local images and complete Markdown passages can be
transferred immediately. Actual format losses retain the original review at the
captured destination version and insertion point, including empty columns.

`prepareContentTransfer` shares the original conversion/attachment/Host preview
path between dialogs and direct manipulation. No new writer or transfer journal
exists. The original `DocumentEditors` transfer observer also retains per-pane
CodeMirror checkpoints; menu/keyboard undo and redo preserve native and source
histories after the original journal restores matching raw bytes. Markdown now
exposes the durable Block transfers history after restart. One active footer owns
transfer feedback across mixed and source panes.

Actual desktop runs exposed and addressed these issues:

- Short-line horizontal whitespace was interpreted as an after-block landing
  even above the block midpoint. Placement now uses vertical geometry.
- Landing inside imported image syntax kept Live Markdown in source presentation.
  Successful drops place the caret after the inserted range.
- Raw HTML converted to readable code without a meaningful warning. The original
  importer now reports that presentation/interaction change for review.
- Markdown had no menu entry for the durable transfer history after restart.
- BlockNote renders a temporary paragraph in an empty column. That presentation
  identity must resolve to the canonical column, not become an invalid target.
- An inactive native source could retain an image formatting toolbar after a move.
  A selection-reset attempt in build 07 did not fix it; the current implementation
  limits that contextual toolbar to the active native pane without changing the
  retained selection. The strengthened build-08 journey verifies that the inactive
  toolbar is absent; the inactive pane retains its original selection highlight.
- Retained source-transfer checkpoints can outlive an open source buffer. Their
  original attachment collector now retains resources needed by earlier undo
  states, including after closing the source file.

Failed runs are retained in `.artifacts/canvas-drops-desktop-01.log` through
`-08.log`. Initial failures included incorrect test assumptions about empty panes
and the changing workspace region label; a later fixture read files before async
undo completed. Product and fixture fixes are distinguished in the evidence.

Build 06 passes the strengthened full desktop journey in
`canvas-drops-desktop-09.log`: three format pairs, actual pointer placement,
copy/move, media decoding, reference repair, exact-file undo/redo, intervening
source typing, menu/keyboard undo, expanded-selection and lossy review, empty
native documents/columns, manual drafts, outside edits during dragging, read-only
refusal, Escape, module/application restart, durable history and Chinese/light
620-pixel stacked presentation. There are no renderer errors. Build 04 passes all
five maintained converter browser cases in the otherwise failed run 06.
Build 07 adds the unsuccessful selection-reset attempt. Its regression run 01
passes twelve cases (reviewed mixed transfers, native transfer history and
dragging, library drops, mixed/source panes and five converters), but fails the
strengthened canvas case at the inactive-toolbar assertion. That failure remains
retained and is corrected in build 08.

## Final qualification

Build 08 passes all eight desktop workflows in
`.artifacts/canvas-drops-regression-02.log`: the strengthened actual canvas-drop
journey, native dragging, editing-attachment retention, appearance, both Markdown
clipboard cases, outgoing clipboard with independent Chrome/Writer consumers,
and source panes. The final candidate is unchanged during those tests.

The earlier full domain suite passes 560 cases in `canvas-drops-domain-03.log`
before the final toolbar/checkpoint-ownership followup. Final affected coverage
passes 29 source-pane/position/content-transfer cases in
`canvas-drops-domain-05.log` and thirteen editing-attachment cases in
`canvas-drops-attachments-01.log`. These are 42 final-source cases, not a repeated
full-domain acceptance. A nonexistent `source-attachments.test.ts` argument in the
former command was ignored by Node and contributes no coverage.

Final renderer and scenario type checks pass in `canvas-drops-types-07.log` and
`canvas-drops-scenario-final.log`. Host types and original Harness, shell, API and
Slot gates pass at their recorded boundaries; the final Client-only changes do
not change those contracts. Final locale verification covers 2,674 EN/ZH messages.
No model inference was used.

Three final canvas screenshots were inspected: mixed native/Markdown transfer,
two Markdown panes and Chinese/light 620-pixel stacked panes. The final validation
record is `.artifacts/canvas-drops-final-validation.json`: all 232 scoped product
inputs and 822 compiled files match build 08, all eleven private launchers are
terminal, and no owned processes remain. Failed runs and private profiles are
retained; the daily desktop profile is unchanged.

Cross-window and same-file cross-source-pane dragging, within-list Markdown
placement, broader provider/platform fidelity and the complete three-layer
program remain open.
