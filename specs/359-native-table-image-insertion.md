# Insert images directly into native table cells

Status: scoped implementation and qualification complete. The complete three-layer
program and all forty requirements remain active and incomplete.

## User contract

The existing cell menu offers Insert image in primary native documents and private
block suggestions. Keep original splitting and configured color availability. The shared native
image form accepts local selection or explicit URL download, previews the actual
pixels, and allows descriptions, captions and bounded dimensions before inserting.
An empty choice cannot insert an image. Clear, Cancel and Escape discard a candidate
without importing or changing the document. The interface states that the image
is appended to the chosen cell, retaining its existing rich content and neighbors.

Apply imports through the existing upload owner and inserts one original native
inline image transaction. Autosave, original history, attachment retention,
private draft recovery and acceptance remain authoritative. Failed imports retain
the form and candidate for retry. A changed or removed table refuses the captured
insertion rather than redirecting it. Unrelated preceding edits and unchanged
node-view remounts remain compatible. Reading and detached previews expose no
insertion controls.

## Existing owners

Extend the original BlockNote cell menu at its public React boundary. Reuse the
editor-scoped image form from spec 358, the original local/WebImageInput sources,
and DocumentSession.uploadFile. The target captures the table identity, exact
table content and physical cell indexes used by the original menu, including
headers and merged cells. Resolve that original cell before committing and insert
an inline node at its end using a ProseMirror step. No new storage, upload, table,
history, module or Agent runtime is introduced.

## Acceptance

Source verification covers original wire replay, undo/redo and reopen; text,
links, marks, cell props and widths; headers, empty and merged cells; shifted
positions; stale/removed targets and empty candidates. Isolated real desktop
journeys cover primary/private menu and keyboard use, preview/clear/cancel,
failure/retry, local and URL insertion, independent undo, actual local bytes,
private isolation, graceful restart, acceptance, EN/ZH dark/light presentation and
independent offline HTML. Retain existing table-image editing, ordinary images,
native table composition and shared conversion regressions.

Pointer resizing, cropping, native table image clipboard/file-drop insertion,
cross-session undo, arbitrary crash timing and wider input/platform/accessibility
and sustained-use acceptance remain open.

## Qualification

Build 86 passes all fourteen final-build Linux desktop workflows in run 110,
including both primary/private insertion journeys, native image details,
table-image replacement, web intake, native composition, rich block suggestions,
portable export and linked reading websites. All 92 affected source cases, ten
browser conversion workflows and ten engineering checks pass. Builds 83–86 have
identical compiled output; only the insertion fixture changed between them.
Source cases ran against build 83 inputs and conversion against build 84 inputs.

Desktop runs 105–108 retain four fixture failures: expecting colors despite their
original disabled defaults; comparing shorthand cells against normalized native
cells; matching ProseMirror separator images and hovering an offscreen private
cell; and an ambiguous action button with an offscreen lazy-loaded merged image.
The final fixture compares complete canonical table structure and exact outside
blocks, scrolls to the actual cell, scopes original actions, and selects only
actual inline images. Source bytes, private isolation, exact undo and PNG pixels
remain independently checked. Both complete insertion journeys first pass in
run 109 and pass again in the final fourteen-workflow run 110.

All 665 captured inputs and 926 outputs match. Eight final screenshots were
inspected: EN/dark candidate forms and inserted content, ZH/light narrow forms,
and two standalone offline HTML exports. The private-content screenshot retains
the original stacked writing/discussion layout and table handles; content and
pixels are checked independently of that partial viewport. Two saved native
documents match exact evidence bytes, four local PNGs retain verified content and
digest names, and both independent exports contain all three images, mixed text,
links, merges and explicit heights. Twenty-four prior immutable records remain
unchanged. No owned build/test/private desktop process remains.

The immutable record is `.artifacts/table-image-insertion-progress.json`, created
by `.artifacts/qualify-table-image-insertion.py 86 110 59`. Failed runs, intermediate
builds, engineering gates and screenshot hashes remain preserved. This qualifies
the contract above; it does not complete the three-layer program or any of its
forty requirements.
