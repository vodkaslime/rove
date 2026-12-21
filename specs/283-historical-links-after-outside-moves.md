# Historical links after outside moves

Date: 2026-12-14. Status: scoped Linux desktop acceptance complete.
Part of the active, incomplete [document editor program](199-document-editor-program.md).

## User behavior

Moving a Markdown folder in the file manager must not make an earlier version's
images disappear when that version is restored. The historical source remains
downloadable byte-for-byte. Restoration continues to respect automatic or manual
saving, the existing comparison guards and ordinary source-editor undo/redo.

Outside movement preserves authored relative URLs, as it does in the live file.
It does not prove that any particular resource moved. Moving a note alone can
therefore leave a missing relative resource or resolve an unchanged URL against
another file at its new base. Rove must not infer resource identity from matching
names or bytes. The reviewed Move and update links workflow remains the operation
that deliberately maintains destinations and resource moves.

An earlier reviewed move may already have translated a revision's URLs. A later
outside move must preserve that translated interpretation, and a subsequent
reviewed move must use the new base. Consecutive moves, module/application restart
and history-only images are part of acceptance, not just unchanged current text.

## Existing owners

`SourceHistory` keeps the original immutable snapshot schema, keys and files.
An optional per-revision `.location.json` sidecar records its interpretation after
an observed move: destination base, observation time and, only when needed, the
already-translated source. A checksum binds those values to the snapshot key.
Legacy snapshots do not need a resource-identity migration.

The original filesystem and `DocumentFiles` retain containment, symlink and write
policy checks. Sidecar writes use original create/version guards. Snapshot and
sidecar versions jointly identify the comparison; a changed context invalidates
restoration. Later reviewed folder relocation uses the existing resource journal
after the interpretation's timestamp. Neither snapshot download nor the live
document is rewritten by outside observation.

History copying carries that context through existing reviewed moves and archives.
Interpretation is published before a new snapshot copy; interrupted copies retain
their original history. Attachment discovery includes original and interpreted
references and reports incomplete sidecars, preventing unsafe cleanup. Copying is
retryable through the existing operation and filesystem owners.

The existing missing-file observation still requires unique local file identity.
Reviewed publication can retain a recovery hard link, which does not qualify for
outside identity following until an ordinary save gives the active file a separate
inode. That existing coverage boundary is not bypassed by these tests.

## Acceptance

- Keep an image only in an earlier revision, then externally move its whole
  folder twice, with a repository/application restart between moves.
- Restore actual original bytes, display the actual local image and retain exact
  ordinary undo/redo and both saving preferences.
- Compose external movement with reviewed file/folder moves in both orders.
- Preserve immutable original snapshots and exact original-source downloads.
- Carry references to history-only images into the original attachment inventory.
- Refuse stale, malformed and symlinked interpretation metadata; keep incomplete
  associations conservative and exercise retry after interrupted publication.
- Exercise original Host transport, existing history, reviewed folder/file moves,
  Trash, attachments and manual-draft recovery regressions.
- Use private profiles, inspect dark and Chinese/light desktop screenshots, and
  record source/build inputs and terminal owned launchers. No model inference is
  needed; daily profiles and frozen release artifacts remain unchanged.

## Verification and retained failures

`packages/editor/test/source-history-locations.test.ts` adds six domain/controller
cases. Initial run 01 passes 14/16 combined old/new history cases. Two new cases
incorrectly assumed reviewed publication had no retained hard links; the original
identity guard correctly refuses those files. The fixtures now perform an ordinary
source save before testing later external following. All six new cases pass in
`.artifacts/history-location-domain-02.log`; the earlier failure is retained.

Build 01 passes the complete new desktop journey and both existing Markdown
history and whole-folder move journeys. Three screenshots have been inspected.
The full editor domain suite passes 529/529 cases on that source boundary; final
types, 2,637 locale messages and original Harness/shell/API/Slot checks pass.
Four original Host/authoring cases also pass. Broader run 02 passes all 16 desktop
cases against unchanged build 01; it is not rebuilt while those consumers run.

The preserved before/after probe now shows the original defect repaired in
`.artifacts/history-location-probe-01.json`. A further probe,
`.artifacts/history-return-probe-01.json`, reproduces a deduplication edge case:
after a reviewed move and outside return, saving the original bytes at the
original path could leave the history's earlier translated interpretation.
`remember` now resets only that derived context when those bytes are authored
again. It keeps the immutable original and invalidates earlier comparisons.
All 17 old/new history cases pass in domain run 03. The desktop journey is
strengthened to require a matching history comparison after this return/save
sequence. The original before-fix probe and the corrected
`.artifacts/history-return-probe-02.json` both remain retained.

Final build 02 passes all 63 affected domain/Host cases and all five desktop
journeys: the strengthened historical-media journey, existing source history,
outside document locations, reviewed folder moves and mixed document Trash.
All 19 distinct affected desktop cases have passing evidence across builds 01–02;
no final-build rerun of the remaining 14 is claimed. The only production change
between those boundaries is resetting a deduplicated snapshot's derived context
when its original bytes are authored again. The complete 529-case domain suite
is build-01 evidence; the final affected suite includes the added seventh case.

Final Host/renderer/scenario types, 2,637 English/Chinese messages, four original
Host/authoring cases and original Harness/shell/API/Slot checks pass. Three final-
build screenshots are inspected, including Chinese/light history and actual
restored media in a narrow pane. All 233 product inputs, 818 compiled artifacts
and seven changed product/test inputs match their final manifests. Exact build-01
changed inputs are archived with matching hashes. All three private desktop
launchers are terminal with no owned process-group or private-profile processes.
All domain, gate and probe tool sessions are terminal.

Consolidated evidence: `.artifacts/history-location-verification-02.json`.
Supporting records include:

- `.artifacts/history-location-build-02.log`
- `.artifacts/history-location-domain-full-01.log`
- `.artifacts/history-location-domain-final-02.log`
- `.artifacts/history-location-desktop-01.log` through `-03.log`
- `.artifacts/history-location-checks-02.json`
- `.artifacts/history-location-source-inputs-02.json`
- `.artifacts/history-location-compiled-02.json`
- `.artifacts/history-location-changed-inputs-02.json`
- `.artifacts/history-location-build-01-sources/`
- `.artifacts/history-location-process-audit-02.json`

Builds retain the existing large-chunk warning. Private desktop sessions report
unavailable accessibility/PipeWire services; this work does not claim screen-reader,
audio-service or cross-platform qualification. No model inference, daily-profile
change or frozen-release rebuild was used.

This increment addresses the defect retained in
`.artifacts/external-location-history-probe-03.json`. It does not complete broader
outside link repair, cross-workspace libraries, writing quality, format fidelity,
performance, retention, synchronization, publication or collaboration.
