# Recover a new note from retained version history

Status: scoped Linux implementation verified. Advances D11–D13 and K09 in the
original forty-requirement, three-layer program; full acceptance remains open.

## Writing outcome

Retained version history is available in Document Trash as well as the existing
settings review. Browse saved versions even when their source note has moved or
been deleted. A full-size, responsive dialog shows native rich content or the
existing bounded Markdown/media reading preview, with exact original source
available for inspection and download. Pick a local destination and recover a
new note, then open it through the original library navigation owner.

Recovery preserves originals and never overwrites an occupied path. Native copies
receive a new document identity through original creation, retain blocks and
metadata, and update self-links. Markdown uses original SourceHistory relocation,
including outside-move context and reviewed resource moves. Only required link
spans change; other source syntax, BOM and line endings remain intact. Unresolved
links are shown rather than silently removed. Existing media is referenced, not
reuploaded, replaced or deleted. Missing media remains missing and can use the
existing attachment recovery mechanisms.

## Ownership

Original repository serialization, native document creation, Markdown file
publication, filesystem policy/path/version checks, and module drain own this
operation. Preview tokens bind the validated snapshot/context version, destination
and interpreted content. Admission reconstructs content in the Host; client-supplied
body data is not authority. Publication uses `createIfAbsent`. The original history
snapshot remains even after successful recovery. No new recovery queue, journal,
attachment store or execution runtime is introduced.

Explicit destinations prevent automatic retries from making unbounded duplicates.
If publication succeeds but its response is lost, the next attempt refuses the
occupied path; the created note remains discoverable in the normal library.
Copy creation has no current-document undo action because it does not change the
open note. The new note uses ordinary save/history/undo once opened.

## Qualification and boundaries

All 55 affected domain cases and three original Host cases pass. They exercise
missing native/Markdown sources, exact source, metadata, opaque blocks, self-links,
outside-move context, recreated paths, stale previews, read-only policy, symlinks,
module withdrawal, configured library roots and original snapshot preservation.
A 55-version namespace also verifies pagination and recovery from an older page.
The failed first domain command did not create or run the new tests; it is not
new-feature evidence. The accepted logs are
retained-recovery-domain-04.log and retained-recovery-host-03.log.

Six distinct Linux desktop workflows have passing evidence. Run 149 on build 112
passes the four original Markdown history/location, mixed Trash and retained-history
workflows. Both new recovery workflows pass on build 113/run 150 and again on final
build 114/run 151. They exercise actual preview/images, downloaded source,
cancellation, stale revisions, occupied destinations, Chinese/light/620px layout,
recovery, opening, typing, autosave, undo/redo and application restart. Original
snapshot and image bytes remain unchanged. No model requests are made.

Ten engineering gates pass in continuous-presentation-gates-77.json on build 112.
Subsequent changes affect only the new dialog, its stylesheet and its desktop
fixture: pagination layout, a localized test selector, failure diagnostics and
preview spacing. Final TSX/fixture types pass in
retained-recovery-final-types-01.log on build 113; build 114 changes only preview
padding. All 700 captured inputs and 932 compiled outputs match build 114.

Independent verification checks actual downloaded source, both recovered and
reopened documents, native new identity/self-links/opaque content, exact Markdown
link-span changes with BOM/CRLF, image dimensions and all 32 preceding records.
The preceding retained-history evidence hashes also remain unchanged. All six
new final-build screenshots were inspected. Evidence and hashes are recorded in
.artifacts/retained-recovery-independent-151.json and
.artifacts/retained-recovery-progress.json. Owned private desktop processes have
stopped.

Earlier failures remain recorded. Gate 75 caught type mismatches, fixed before
gates 76/77. Run 147 exposed a missing library Trash shortcut and an ambiguous
legacy history-warning selector; both were corrected. Run 148 exposed inherited
settings styles breaking the modal at 620px; a body portal isolates its layout.
Run 149 passed that layout and actual recovery but failed both new workflows
because the test searched for an English region after selecting Chinese. The
fixture now uses the original locale dictionary. Screenshot inspection also led
to compact, separately visible pagination and preview padding; recovery contents
and geometry assertions were not weakened.

The legacy Markdown history test previously wrote to a fixed artifact directory,
which runs 147/148 reused outside the runner's protected-directory list. Its known
run-148 outputs were copied into that run's own evidence; preservation of every
older screenshot is not claimed. The fixture now uses per-run output paths,
verified by run 149. No preceding receipt referencing that legacy directory was
found. This boundary does not change the 32 verified preceding records.

This is recovery as a new note, not restoration of a deleted native document's
identity, discovery of unknown archive formats, damaged-snapshot repair or a
replacement for the existing Trash restore workflow. Bounded preview conversion
never becomes the saved Markdown source. Wider input, accessibility, platform,
producer and sustained-use acceptance remain open.
