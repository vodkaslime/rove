# Native table composition and portable alignment

Status: scoped build-07 Linux qualification complete. Full three-layer acceptance
remains incomplete.

Advance D07, K10 and A09 with the maintained native table merge/split and header
controls, including private structural suggestions. Preserve original block
schema, ProseMirror history, local saving, live authority, canonical archives and
read-only protection. All forty requirements in specs 199/200 remain active.

## Product behavior

The main native editor and private block-suggestion editor enable BlockNote's
existing merge/split and header controls. The original selection toolbar merges
horizontal, vertical and rectangular selections. The cell menu splits a merged
cell; row/column handles toggle headers. The compact cell-menu trigger has an
accessible EN/ZH name. No additional table engine or block type is introduced.

Whole-table merging retains the original number of columns, known column widths
and every selected cell's text. Fully covered rowspan rows contain zero new cells,
matching the maintained ProseMirror table schema. Native persistence, reopening,
undo/redo and the original private-suggestion review retain these structures.

Markdown delimiter alignment enters the maintained parser's native cell
properties. Uniform unmerged native columns export as ordinary GFM alignment
colons. Existing width metadata retains its original source offsets and relative
weights. Native HTML export keeps per-cell alignment and row/column spans.
Direct sanitized HTML intake restores known alignment and bounded pixel widths
from an ordinary colgroup, including first-row column spans. It does not fetch
resources or execute styles. Percent, computed or incompatible geometry is not
silently interpreted as pixel widths.

GFM cannot express native spans, justification or different alignments within one
column. Existing conversion review discloses those losses. Original native
packages retain exact canonical content; HTML reading copies retain spans and
alignment. Delimiter weights are not a cross-editor width standard.

## Original merge and history owners

The upstream merge command deletes later cells and inserts copied paragraphs
into the first cell. Its inverse deletes those copied paragraphs, including
subsequent peer input. This failure occurs with upstream history alone; it is
not introduced by saving, the Host or wire replay.

The maintained `prosemirror-tables` patch joins populated adjacent same-row cells
through ordinary structural steps. Cross-row merging moves actual paragraphs
past unselected cells through `roveTableCellMove`, registered with ProseMirror's
public Step interface. Its inverse wraps the current paragraphs into their
original cell, retaining subsequent input. Its reversible position map retains
moved text, outside text, pending input and peer selections. Empty cells retain
the original behavior. The command also preserves every selected column's width.

The registered move step is a new representation: Host and Client must load this
editor version. No mixed-version compatibility is claimed. Original history,
rebasing, JSON-step transport, Host authority, Client replay and presence mapping
remain the owners. Both ESM and CommonJS distributions carry the patch. No second
history engine, collaboration service or persistence field is added.

Native canonical files represent cell paragraph boundaries as line breaks.
Build 07 uses one ordinary replacement step for each boundary during the original
merge transaction: both structural tokens become one hard break. Making this
replacement atomic keeps peer text on the correct side of the boundary through
rebasing and undo. The merged node now exactly equals its canonical reopened
node. Generic schemas without native tableParagraph/hardBreak types retain the
upstream paragraph representation.

There is no Client-side join-normalization adapter in the final implementation.
Offline merge history stays in the original editor; starting collaboration and
reopening an already merged file both use the same canonical representation.
The session validates complete canonical content and exact nodes at join.

An independently reopened replica can still encode equivalent table defaults
differently from the Host's historical archive. At the existing clean join
boundary, the original document owner refreshes canonical source from the Host
only when file version, path, document identity, creation identity and the local
revision still match. Incoming source is validated before application. Dirty
buffers, pending resources, conflicts and edits arriving during either read/join
request retain their original guards. This fixes switching a rejoined writer to
read-only following without another save or discarding unsaved input.

## Installed patch verification

A prior reinstall omitted the final Core stylesheet rule because the edited
stylesheet lacked a trailing newline. Image resize handles consequently retained
`pointer-events: none`. The tracked stylesheet now has the required terminator.

`verify:editor-patches` checks all seven installed patched package versions and
reverse-applies their tracked patches to temporary copies. Only the terminal
newline convention is normalized; actual patch lines must match. Installed files
are never modified. Root build, desktop build and test commands run the gate.
The final gate accepts the repaired installation and rejects the retained faulty
stylesheet. Build snapshots include installed modified dependency files as well
as source, manifests and patches.

## Logic and Host qualification

Build 07 captures 548 inputs and 916 compiled outputs. All 168 affected cases in
thirteen files pass in `native-tables-logic-25.log`. This includes:

- Thirty-six explicit-style cases spanning all four original cells, horizontal,
  vertical and rectangular merges, and both concurrent arrival orders plus
  post-merge input. They check exact styles/content, selections, independent
  histories, canonical restoration and unrelated opaque blocks.
- Three default-style cases check ordinary typing after a canonical hard break:
  the new prefix keeps its default marks, the original text retains its marks,
  and both participants' undo/redo restore exact original canonical blocks.
- Three fresh-file joins preserve pre-join history and subsequent independent
  editing. Nine offline-merge joins cover the three directions and peer arrival
  orders while retaining the original merge undo. Changed-content and metadata
  joins apply no transaction and perform no write.
- Host tests cover equivalent canonical source refresh without saving, and local
  input arriving during each of the pre-join read and join requests.
- Three table-position cases verify every original text position, inverse maps,
  serialized step replay/inversion, exact column widths and exact native-node
  round trips. Six cases cover populated/empty adjacent cell combinations.
- Existing native schema, conversion, transfer, private suggestions, live
  suggestions, source exports and original transaction tests remain included.

The explicit-style matrix selects the original cell's marks when inserting its
prefix. This preserves the earlier exact rich-content expectations after merged
paragraphs become hard breaks; separate default-input cases verify ordinary
unstyled typing. No peer-retention, independent-history or canonical-restoration
assertion is removed.

The generic CommonJS replay/history check passes in `native-tables-cjs-03.log`.
`native-tables-cjs-04.log` additionally verifies all three native merge directions,
canonical paragraphs, serialized replay and peer-preserving undo/redo. Scenario
and Host types, installed patches, locale, Harness, shell, API and Slot gates pass
in `native-tables-gates-06.json`, retaining 3,087 EN/ZH messages.

## Desktop and failure boundaries

Previous results remain immutable:

| Build | Runs | Retained result and boundary |
| --- | --- | --- |
| 01 | 01 | Four desktop workflows pass. |
| 02 | 02–03 | Ten workflows pass in run 02; run 03 exposes horizontal peer-text loss while native composition passes. |
| 03 | 04–05 | Same-row repair; seven distinct workflows pass across the two runs. Run 04 retains the width-autosave baseline race. The immutable progress-01 record still reports the then-unfixed cross-row loss. |
| 04 | 06–07 | Cross-row repair; run 06 passes eight of eleven, run 07 four of five. Actual image resizing fails because of the installed stylesheet defect. Whole-table separators and the width-autosave fixture are separately corrected. |
| 05 | None | Installed CSS repair and patch gate; no desktop run. |
| 06 | 08 | Ten of eleven workflows pass. Images, writing and merged-file rejoining pass; later switching to read-only fails on differing canonical cell encodings. |
| 07 | 09–11 | Run 09 passes ten of eleven; runs 09/10 retain the new offline raw-pointer selection failure before merging. Run 11 passes the complete independent-Client workflow using an explicit native Shift-click range for that initial step. Subsequent original drag gestures remain unchanged. |

The original cross-row reproduction and its failing log are retained; the same
source passes after repair. `native-tables-canonical-join-before.log` records all
three fresh-join failures. `native-tables-offline-join-before.log` records the
offline-start failure. `native-tables-join-boundaries-before.log` retains ten
failing join regressions and the two passing draft guards before their repair.

Logic logs 14–24 retain intermediate failures and corrections. The two-step
normalization and Client-side join adapter are not shipped. The atomic replacement
is part of the original merge transaction and passes the final matrix. The new
offline-join case checks exact reopened editor nodes and unrelated opaque blocks;
a newly created room has no earlier shorthand-cell archive to restore. Existing
rooms still require exact original canonical restoration after both writers undo.

The desktop suite uses private profiles and workspaces, no model inference and
no daily settings changes. It covers actual pointer merge/split/header controls,
whole-table dimensions/widths, disk saving/restart, independent native Clients,
offline merge then join/undo, merged-file reload/rejoin, read-only following,
private suggestions, clipboard/images, Markdown/native conversion, cross-format
drops, original Markdown exports and standalone HTML rendering. Image resizing
requires a pointer-active handle, active dragging, measured growth and retained
local/restarted width. Runs 09/11 establish eleven distinct passing workflows on the same production
build. The only post-build input change is `tests/live-blocks-desktop.spec.ts`:
explicit native-window focus, technical-render readiness and the original
Shift-click range gesture replace only the new initial raw-coordinate gesture.
The two-cell selection, merge, disk, undo and subsequent original pointer checks
remain. The failure of the first raw gesture is retained, not reclassified as a
passing interaction. Updated scenario types pass in
`native-tables-scenario-types-05.json`.

All 547 production/other captured inputs remain unchanged out of 548; all 916
compiled outputs match build 07. Eight final-build screenshots were inspected:
whole-table merge, compact Chinese split menu, independent HTML, private rich
suggestion review, restored image writing, offline-to-live original undo, retained
vertical peer input and Chinese read-only presence. Deliberately absent fixture
video/PDF resources retain their existing fallback; this is not a playback claim.
The complete two-Client result reports distinct native processes, schema parity
and no page errors. All private processes are finished and collected.

`.artifacts/native-tables-validation.json` freezes this scoped qualification,
source/build/test boundaries, retained failures and inspected evidence. The earlier
335 validation and the historical incomplete progress-01 record remain unchanged.

## Remaining scope

This increment does not establish Notion/Obsidian parity or complete any of the
three layers. Arbitrary nested cell blocks, wider spreadsheet fidelity, broader
interoperability, accessibility, platform and collaboration scale remain subject
to the original program. The 720-pixel private-profile shell diagnostic can wrap
outside the editor; readable cell controls do not establish whole-shell narrow
layout acceptance. Personal identities, document invitations/roles/revocation,
full sync/publication coverage and the other requirements remain active.
