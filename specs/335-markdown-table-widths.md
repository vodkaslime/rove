# Persistent Markdown table widths

Date: 2026-12-15. Status: scoped Linux implementation verified; full program incomplete.

Advance D07 through direct pointer resizing, keyboard separators, a contextual
percentage control and equal-width reset. Widths remain in the ordinary GFM
delimiter dash lengths as relative weights. No companion file, metadata record,
replacement editor or persistence owner is introduced. Other Markdown consumers
may ignore the proportions while retaining the complete table.

Preserve alignment colons, padding, container prefixes, BOM, mixed line endings,
other cells and original undo. Column movement/deletion carries its delimiter
weight. Pointer resizing previews locally and commits one original transaction
on release; Escape, pointer cancellation, changed source and teardown discard
the preview. Reading mode cannot resize. Private suggestions retain their
independent editor, saving and undo. Shared rich conversion should carry the
same relative widths into original native tables and HTML reading exports.

Qualify actual pointer and keyboard interaction, local autosave, exact undo/redo,
cancelled and stale gestures, manual drafts, outside source changes, table
structure, media continuity, narrow EN/ZH layouts, independent suggestion editing,
restart and exported reading copies. All forty requirements and complete
three-layer acceptance remain open.

## Implemented behavior

The existing visual Markdown table owns the drag handle, keyboard separator,
contextual percentage input and reset command. Pointer movement previews only
the original colgroup; release commits one original CodeMirror transaction.
Escape, pointer cancellation, stale source and teardown discard the preview.
Arrow keys adjust the adjacent pair by two percent, Shift by ten percent, and
Home/End select five/ninety-five percent. Column movement carries its delimiter
weight with its content. Reading mode cannot change widths.

Only delimiter dashes change. Alignment colons, authored whitespace, cells,
container prefixes, BOM, mixed line endings and surrounding source retain their
existing owners. Delimiter weights are positive bounded integers, normalized to
approximately one-percent resolution for ordinary tables. Other Markdown tools
can ignore these proportions, and formatters that rewrite delimiters can reset
them. This is not a cross-editor column-width standard. No sidecar or new store
is introduced.

The maintained GFM tree identifies source tables for disposable rich views and
conversion. The existing BlockNote parser consumes numeric cell widths; the
existing HTML/Markdown exporter carries original colgroup proportions back into
delimiter dashes. Shape/count mismatches are skipped instead of assigning a
different table's widths. Native minimum cell sizes still apply. Original
filesystem, autosave/manual preferences, undo, import/export and private
suggestion ownership remain unchanged.

## Findings during qualification

Desktop run 01 on build 01 passes the private-suggestion journey and the main
pointer/keyboard, autosave/manual saving, restart, outside-change and independent
HTML checks. The final Chinese control lookup fails because the new labels were
missing from the original table locale bridge. Build 02 includes those labels
and selects the focused separator's column before a contextual action. Build 04
removes the browser's default focus rectangle while retaining an explicit visible
focus line. Run 02 passes the complete main and private-suggestion workflows.

Run 02 also exposes an actual native Markdown export defect: a callout's passage
joins the following table header without a line break. Diagnostic run 03 retains
the exported Markdown and reproduces it. The callout's detached HTML serializer
now puts its inline content in a semantic paragraph, preserving block boundaries
through the maintained Markdown converter. Build 05 includes that fix and the
strengthened native-export/import and media-playback assertions. Failed runs are
retained; they are not accepted as passing evidence.

## Final qualification

Run 04 passes all four complete build-05 workflows: main resizing, private
structural suggestions, native portability and table media. Assertions cover
exact source/local bytes, original undo/redo, manual-save preference, cancelled
and stale gestures, reading mode, app/module restart, independent suggestions,
native Markdown export/import and actual HTML geometry in a separate sandboxed
browser window with no Rove preload. Column adjustment and undo retain the same
image/audio DOM nodes and uninterrupted audio playback.

Run 05 passes five workflows on unchanged build-05 product code: cross-format
canvas drops, original Markdown export, main resizing, original cell writing and
original table structure. The main scenario now explicitly focuses and edits the
Chinese percentage input in a 520px window before capturing the screenshot.
The type project now includes all affected desktop scenarios. These are the only
two post-build input changes; production source and all compiled outputs match.

The run-05 outer tool/launcher process exits 143 before completion. Its original
inner runner continues and records exit 0 with five passing tests. The recovery
record retains both results, restores the exact previous evidence directories,
verifies unchanged test hashes and confirms no live owned processes. The outer
interruption is not described as a successful outer launch. No test is restarted
or weakened to obtain that result.

| Evidence in `.artifacts` | Result |
| --- | --- |
| `table-widths-inputs-05.json`, `table-widths-compiled-05.json` | 511 unchanged inputs out of 513; two documented test/type-project changes; all 914 outputs match. |
| `table-widths-logic-03.log` | All 81 affected cases across nine logic/Host test files pass against final product source. |
| `table-widths-desktop-04.log`, `table-widths-result-04.json` | Four complete Linux desktop workflows pass. |
| `table-widths-desktop-05.log`, `table-widths-result-05.json` | Five inner workflows pass; interrupted outer launcher and original inner exit remain distinct. Eight distinct workflows pass across runs 04/05. |
| `table-widths-gates-02.json`, `table-widths-scenario-types-01.json` | Renderer, Host and all affected scenarios typecheck; original Harness/shell/API/Slot gates and all 3,085 EN/ZH entries pass. |
| `table-widths-validation.json` | Immutable source/build/test boundaries, six inspected screenshots, original requirement IDs, previous checkpoint hash and no live private processes. |

Inspected screenshots cover final dark table geometry, independently opened
native/Markdown HTML, table media, private suggestion review and the reachable
Chinese/light percentage/reset controls. They supplement actual interactions and
source assertions. The daily desktop profile and selected model settings were
not changed; no model was invoked.

## Remaining scope

The width encoding is ordinary GFM, not a portable width standard. Other editors
can ignore it, and external Markdown formatters can normalize delimiter lengths.
The inspected HTML reading copy preserves widths but simplifies some Markdown
cell alignments; exact source/package colons remain intact. Correcting rich-copy
alignment remains a concrete follow-up rather than an implied acceptance claim.

Merged cells, arbitrary block nesting in GFM cells, broader spreadsheet
interchange, wider codec/input/platform quality and sustained-use acceptance
remain open. All forty requirements and full Notion/Obsidian-level three-layer
acceptance remain active and incomplete.
