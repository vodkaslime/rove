# Attachment file renaming

Date: 2026-12-14. Status: scoped Linux checkpoint verified; complete editor program open.

This increment advances D08, D11–D13, K06, K09 and K12 of
[the complete editor program](199-document-editor-program.md). All forty
requirements and all three layers remain active and incomplete.

## User behavior

The attachment library offers **Rename attachment file** for an existing local
resource. The user enters a leaf filename, reviews affected documents, and applies
the change. The operation changes the actual filesystem path in the same folder,
updates exact native and Markdown references, and never replaces an occupied
destination. Document-body labels and literal source text remain authored content;
default media names that match the previous filename follow the new name.

Managed imported resources and referenced ordinary workspace resources share this
path. Notes themselves continue to use document organization. Existing attachment
details edit presentation independently from the physical filename.

## Original ownership

- Extend the existing `LibraryMoves` journal and `FolderMoveTree` to a single
  regular-file root. Do not introduce a separate operation journal or runtime.
- Retain original filesystem policy, contained paths, guarded versions, digest
  checks, immutable reviewed bytes, separately captured source inodes, staged
  publication and interrupted continuation.
- Rewrite parsed Markdown destinations and canonical native resource values;
  preserve source bytes outside those edits, custom display labels and code.
- Carry attachment moves into existing historical-location interpretation and
  attachment inventory. Preserve the managed resource URL and current filename.
- Missing former names in retained drafts/undo can read the journal's reviewed
  immutable content through the original resource readers. A newly created file
  at the old path remains independent. Verify retained bytes in bounded chunks
  and cache verification only for the observed filesystem version.
- Merge live/closed-window reference observations against known missing-path
  relocations, without rewriting their ownership records or hiding reused paths.
- Reuse document/source guards, refresh, undo and recovery dialogs. Named manual
  drafts are not silently saved or overwritten to permit a rename.

## Qualification findings

The first desktop run reproduced a false conflict after a rejected preview:
`guardFileEdits` included an untitled source buffer in its file refresh. The
original guard now excludes empty paths, with a regression proving repeated
preview, actual rename and refusal of a genuinely dirty named source.

Build 03 passes the complete new Linux desktop journey, including collision
recovery, physical bytes, exact mixed-ending Markdown, native default names,
retained writing undo, image loading, application restart and live EN/ZH theme
changes. All nine build-03 desktop regressions pass in run 04. This evidence
precedes the historical-cutoff fix, clearer display-name labels, compact
filename review and case-only filename support in final build 05.

Additional qualification reproduced and repaired a historical timing defect: a version first
captured while applying the move may be dated after the move's interpretation
cutoff. `attachment-rename-history-baseline-01.log` preserves the failing
assertion. The final implementation archives affected originals before that
cutoff; the added final-source regression verifies that the version captured by
rename itself follows the new resource when restored.

The final preview shows leaf filenames and puts full locations behind an
expandable detail. Image/audio/video/file details now say **Display name**;
the physical rename form retains **File name**. The complete final new desktop
journey passes, including a measured 780px private window in Chinese/light mode.
Three final screenshots were inspected. Case-only renames and a reviewed rename
back have domain evidence on the case-sensitive Linux filesystem. Case-only
rename on a case-insensitive filesystem is not yet supported: the existing
destination is refused. Wider platform behavior remains separate work.

The first build failed because new Chinese dictionary entries were inserted into
an import declaration. It was corrected before any desktop launch. The following
early type check saw stale generated locale types; the rebuilt types pass. A later
desktop run stopped on an ambiguous test status locator while both loading and
rename-success statuses existed; the precise success assertion replaces that
locator, without weakening filesystem or interaction checks.

## Final evidence

All paths below are under `.artifacts/`. The final product is build 05.

| Evidence | Verified scope |
| --- | --- |
| `attachment-rename-domain-05.log` | All 32 cases pass across attachment rename, attachment inventory/retention and existing mixed-document/folder moves. New cases cover real binaries, exact source, native/history references, retained draft reads, missing-path inventory, naming collisions, case-only rename/back, stale/corrupt inputs, interrupted continuation and original client guards. |
| `attachment-rename-regression-05.log` | All 13 actual Linux desktop cases pass: the complete new rename journey, three attachment discovery/repair journeys, mixed library movement, multimedia, four writing/clipboard/table/search journeys, inline PDF, Markdown movement and Markdown resources. |
| `attachment-rename-regression-provenance-05.json` | Final scenario hashes and unchanged test inputs throughout the run. Earlier failed runs and build-03 passing regressions remain separately retained. |
| `attachment-rename-{host,renderer,scenario}-types-05.log` | All final Host, renderer and selected scenario types pass. |
| `attachment-rename-verify-*-05.log`, `attachment-rename-test-slots-05.log` | Original Harness, shell, API, Slot and locale gates pass; 5,099 Harness files, 73 Client Slot contracts and 2,713 EN/ZH messages remain checked. |
| `attachment-rename-inputs-05.json`, `attachment-rename-compiled-05.json` | Matching 247 product inputs and 830 compiled outputs; fifteen product files differ from prose-layout build 02. |
| `attachment-rename-final-validation.json` | All forty requirements remain, the three inspected final screenshots exist, four private launchers are terminal and no owned desktop processes remain. |

The final new journey's screenshots are in
`attachment-renames-desktop-tM4UN6/`: `01-rename-preview.png`,
`02-renamed-attachment.png` and `03-chinese-light-narrow.png`. They show compact
filename review, the actual renamed image and a 780px Chinese/light window.
These scoped checks do not establish complete accessibility or platform parity.

## Remaining scope

This checkpoint does not complete attachment management or editor parity.
Cross-window concurrent writing, closed recovery drafts, references outside the
selected editor's discovery scope, portable exports and
synchronization after restoring old references require additional end-to-end
qualification. Resource readers retain old bytes inside Rove; an external
application does not know Rove's recovery journal. Arbitrary outside edits,
cross-workspace movement, automatic retirement of retained move data, broader
codecs/platforms, publication and collaboration remain separate open work.

The source-wheel observation retained in spec 299 is unrelated and remains
unexplained. No daily desktop/model configuration changes or local inference are
part of this increment.
