# Selection drops between views of the same file

Date: 2026-12-14. Status: scoped Linux implementation and acceptance complete;
the complete three-layer editor program remains incomplete.

Continue D05/D06/D17 of the complete document-editor program. A selection dragged
between two views of one Markdown file is an ordinary local edit: retain the exact
selected text, permit inline destinations and preserve unsaved writing. Do not
expand the selection to blocks or use a cross-file transfer journal. Different
files continue to use the original reviewed or direct block transfer.

Use one original CodeMirror transaction in the destination pane, the existing
peer mapping and one file writer. Move and copy preserve untouched bytes and the
selected raw line endings. Normal destination undo/redo must restore the whole
operation, while each pane retains earlier independent history. A move into its
own selection is a no-op. Read-only, stale, withdrawn and busy views must never
fall through to upstream source deletion. Source-editor dragging within one view
remains owned by CodeMirror.

The destination shows a caret at the actual insertion position; it does not show
a paragraph boundary or a cross-file confirmation. Successful drops focus the
destination and select the inserted text through the original pane owner. Manual
saving remains manual, and automatic saving uses the existing local-file owner.

Acceptance requires exact-byte domain checks and actual desktop mouse drags:
partial text, multiline mixed endings/BOM, before/after/inside-selection
positions, copy, undo/redo and interleaved pane history; source and live Markdown,
read-only/stale/cancel refusal, manual drafts, local images, module/app restart,
and Chinese/light/narrow presentation. Regress cross-format/native dragging and
source panes. Retain failed evidence and source/build boundaries. This increment
does not complete cross-window dragging or any of the three layers.

## Implementation and observed defects

The original drag owner recognizes two panes belonging to the same controller
and document. The original controller resolves a text-caret destination and
applies one selection transaction in that pane. It retains the selected raw
bytes, exact untouched slices, ordinary undo isolation, existing attachment
mapping, recovery and save scheduling. Overlapping moves do not edit content.
Different controllers or files cannot accidentally take this local path.

The first exact-byte tests reproduced a peer-history defect: the active view's
undo restored mixed newlines, but its peer reconstructed inserted text using one
newline convention. Activating that peer could then replace the canonical raw
buffer. `sourcePeerTransactions` now passes the original transaction's final raw
text through the existing source-text effect while retaining each pane's own
selection and history. The failing domain log remains retained.

The first renderer type check used outdated compiled locale declarations for
the two new selection-marker labels. Building the runtime resolves that mismatch.
The second type check exposed an overly narrow inferred attachment-effect array;
an explicit `StateEffect<unknown>[]` annotation corrects it. Build 02 changes only
that annotation from build 01; its only compiled-file difference is the editor
Client source map. These failures remain in `selection-drops-types-01.log` and
`selection-drops-types-02.log`.

## Qualification

The full domain suite passes 568 cases on build-01 source in
`.artifacts/selection-drops-domain-03.log`. All 39 affected final-source controller,
pane, editing-attachment and transfer-client cases pass in
`selection-drops-domain-04.log`, including strengthened no-op boundary assertions.
The new private Linux desktop journey passes on build 01 in
`selection-drops-desktop-01.log`: actual pointer move/copy and inline placement,
multiline mixed-newline movement before its source, exact-file undo/redo,
intervening typing, overlapping move, Escape, read-only refusal, source/live
Markdown, decoded local image, outside edits during dragging, manual drafts,
module/app restart and Chinese/light 620-pixel stacked presentation.

Final build 02 passes all nine desktop workflows in
`selection-drops-regression-01.log`: the complete new selection-drop journey,
cross-format canvas drops, native dragging, source panes, mixed panes, editing
attachment retention, both Markdown clipboard cases and Markdown version history.
The strengthened new journey passes a second time on the final candidate.

Final renderer, scenario and Host types, 2,676 EN/ZH locale messages and the
original Harness/shell/API/Slot gates pass. Three final-build screenshots were
inspected: move, copy and Chinese/light stacked views. The exact source/build
boundary, test hashes and evidence are in
`.artifacts/selection-drops-final-validation.json`: all 232 scoped product inputs
and 822 compiled files match, both private desktop launchers are terminal, and no
owned processes remain. Private evidence and failed domain/type runs are retained.
No model inference, replacement runtime or daily desktop settings were used.

Cross-window dragging, structural insertion of cross-file content within Markdown
lists, wider input/platform fidelity, long-document performance and all remaining
three-layer requirements stay open. The full goal remains active and incomplete.
