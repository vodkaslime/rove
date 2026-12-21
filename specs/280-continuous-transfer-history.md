# Continuous block-transfer undo and redo

Date: 2026-12-14. Status: scoped native transfer history verified; full program incomplete.
Part of the active, incomplete [document editor program](199-document-editor-program.md).

## User behavior

Moving or copying blocks between native documents must remain part of ordinary
writing. Typing after the transfer undoes first; the next Undo restores the
transfer's original files. Redo reapplies the transfer and then restores the
later typing. Earlier typing keeps its original native history. Dismissing the
status-bar notice does not discard keyboard history.

Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y use the existing native history and
transfer receipts. Consecutive transfers retain their order. New native edits
clear the affected transfer redo branch. The existing result, status-bar and
Block transfers history surfaces offer Redo transfer after undo. Durable transfer
undo/redo remains available after application restart through the history dialog.

## Existing owners and data integrity

The original Host transfer journal now supports replay of its immutable after
snapshots. Replay still verifies the before/after snapshot digests, current files,
original filesystem write permissions and managed resources. Destination and
reference writes precede source removal, including a final recheck of prior
writes. Interrupted replay uses the same pending journal and continuation path.
The original version history retains replaced file bytes.

For native undo/replay only, the existing `sameDocumentContent` comparison permits
the same content with a newer automatic-save timestamp or different JSON key
order. Actual content and metadata differences still refuse the operation.
Markdown and initial application remain byte-exact. Checks are repeated before
each write; this does not turn the multi-file operation into an atomic transaction.

The original DocumentEditors owner captures immutable ProseMirror states at
transfer boundaries. After the Host restores matching content, only the same
surviving view, schema and native history plugin can restore that checkpoint.
Public ProseMirror reconfiguration retains currently installed contextual-control
plugins. The existing transaction collector and position owner remain in use.
Up to 100 transfer checkpoints are retained for the editor lifetime; older
receipts remain in durable transfer history. Native history is not persisted.

DocumentBlockConversion records the maintained schema's rendered defaults beside
the canonical source. Unchanged defaults and original inline representations stay
out of saved JSON when the source omitted them. Actual style edits still save;
unknown fields and module payloads retain their original archive ownership.
This prevents an ordinary edit/undo from silently materializing default fields
throughout an otherwise unchanged document.

The built-in and editable template use the original Harness Host registration
for redo. No replacement runtime, filesystem owner or permission path is added.

Visual review also exposed an English empty-document placeholder after a live
Chinese switch. The original PlaceholderExtension captures its text in CSS.
The locale effect now uses public extension replacement for that presentation
only, retaining the original editor, document, selection and history.

## Reproduced failures

- Desktop 01 reproduces failed transfer undo after typing/undo on the previous
  accepted build. Desktop 02 retains that failure on the first implementation.
  Exact revision/byte checks and schema-default materialization were involved.
- Desktop 03 passes the previously failing undo but exposes the missing original
  Host method registration for redo. Its workspace and error remain preserved.
- Desktop 04 reaches native typing redo and fails. Desktop 05 records that content,
  view and epoch match, but transient contextual plugins differ. Requiring the
  entire plugin array to have identical instances incorrectly skipped restoration.
- Build 05/type check 03 expose an incorrect HistoryExtension import. The public
  `@blocknote/core/extensions` entry is used instead. Temporary diagnostics are
  removed from subsequent builds.
- Desktop 06 passes the complete then-current journey on build 06, including
  later typing, notice dismissal, successive transfers, Ctrl+Y, original files,
  media, cancelled/read-only/stale drops, restart and history-dialog redo.
- Desktop 07 passes eleven affected regressions but its drag case issues a
  keyboard command without first observing destination focus. The helper now
  explicitly requires that product behavior. Desktop 08 passes the strengthened
  complete journey on the same build 07, including typing before a move and
  redo-branch invalidation. Both the failed run and its workspace are retained.
- Desktop 08 screenshot review exposes the live-language placeholder defect.
  Build 08 changes only the locale effect in DocumentPanel. Desktop 09 reaches
  the new final assertion with actual Chinese CSS content, but the test reads a
  nonexistent `emptyDocument` dictionary field. It now compares the maintained
  locale's `default` field. This failed assertion remains recorded separately
  from product behavior; the complete final-build desktop 10 rerun passes.

## Qualification

Final qualification uses build 08. Build 07 has scoped passing evidence for all
twelve affected journeys across desktop runs 07–08. After the display-only change,
all seven final-build native writing/history/module cases have passing evidence
across runs 09–10. Desktop 10 also passes the 2,000-passage corpus; the final
5,000-passage corpus passes separately. These are scoped source-desktop results,
not qualification of a frozen packaged release.

| Evidence under `.artifacts/` | Result and boundary |
| --- | --- |
| `transfer-undo-desktop-07.log` | Build 07: 11/12 pass; destination-focus precondition failure retained |
| `transfer-undo-desktop-08.log` | Build 07: complete strengthened native transfer journey passes |
| `transfer-undo-desktop-09.log` | Final build 08: six affected regressions pass; final placeholder assertion uses a nonexistent dictionary field |
| `transfer-undo-desktop-10.log` | Final build 08: corrected complete transfer journey and 2,000-passage native/Markdown writing both pass |
| `transfer-undo-scale-02.log` | Final build 08: 5,000-passage native/Markdown writing, saving, undo and restart pass |

The transfer journey uses actual mouse dragging and keyboard input, checks exact
saved files and managed image bytes, and exercises earlier/later typing, multiple
transfers, new-edit redo branches, Ctrl+Y, dismissal, source changes, read-only
refusal, cancellation, nesting, columns, same-note edits, empty destinations,
restart and history-dialog redo. Three final desktop-10 screenshots are inspected:
dark transferred content, reopened panes and Chinese/light/narrow redo. The last
also verifies the actual upstream placeholder CSS is Chinese. The footer retains
save status and reachable redo. Repeated navigation/title rows and narrow writing
space remain broader presentation requirements.

Earlier-boundary full editor domain tests pass all 518 cases in
`.artifacts/transfer-undo-domain-full-02.log`. Three added Host cases exercise
native timestamp equivalence, newer Markdown/metadata refusal, interrupted redo,
repository restart, damaged snapshots and late destination changes. Conversion
coverage includes omitted defaults, original inline content, actual style
changes/undo and opaque fields.

The actual Harness runner and original authoring guide pass all four cases in
`.artifacts/transfer-undo-runtime-tests-01.log`. The new runner case exercises
registered apply/undo/redo, exact disk snapshots and refusal of newer writing;
it would catch the missing Host registration independently of the browser.

Build 08 types and original gates pass in
`.artifacts/transfer-undo-final-checks-08.json`, including the original Harness/shell
checks, API/Slot catalogs and 2,634 English/Chinese messages. Product inputs and
compiled artifacts are recorded in `.artifacts/transfer-undo-source-inputs-08.json`
and `.artifacts/transfer-undo-compiled-08.json`.

The final scenario type check is `transfer-undo-scenario-types-04.log`. All 232
recorded product inputs and 816 compiled artifacts match. The process audit records
twelve terminal private launchers with no owned processes; failed workspaces and
evidence remain intact. Consolidated source/evidence hashes and exact build
boundaries are in `transfer-undo-verification-01.json`. No build ran while a
desktop test was active. No model inference was used.

## Long-writing regression measurements

The original corpus verifies native and Markdown file contents, undo/redo,
opaque data, PNG bytes and application restart. Builds and other CPU-heavy
checks are stopped during measurement. The keydown-to-frame metric remains
the paint proxy defined in spec 271, not physical-input latency.

| Build / corpus | Native p95 | Markdown p95 | Evidence |
| --- | --- | --- | --- |
| Build 07 / 2,000 passages | 34.6 ms | 43.7 ms | `transfer-undo-scale-01.log` |
| Final build 08 / 2,000 passages | 32.5 ms | 43.6 ms | `transfer-undo-desktop-10.log` |
| Final build 08 / 5,000 passages | 89.7 ms | 60.2 ms | `transfer-undo-scale-02.log` |

Each row is one short workload. These measurements show scoped regression
behavior; they do not replace the repeated measurements, many-note/media-heavy
corpora or sustained-use requirements. In particular, one final 5,000-passage
result below 100 ms does not close the performance gap recorded in spec 272.
Raw metrics and their exact carriers are indexed in `transfer-undo-performance-01.json`.

## Remaining boundaries

Keyboard integration covers native editor lifetimes with surviving checkpoints.
Cross-format native/Markdown keyboard-history integration, closed/recreated
native views, application-wide metadata undo and multi-window history need
separate work. Durable history remains the recovery path when a native checkpoint
is unavailable. Changed files and unfinished drafts must still be resolved.

This increment does not establish Notion or Obsidian parity. Wider writing/input
quality, cross-format direct dragging, interoperability, long-document and
large-library performance, retention, synchronization, publication and
collaboration remain in the full three-layer program. Tests use private profiles
and workspaces; daily settings and model configuration remain untouched.
