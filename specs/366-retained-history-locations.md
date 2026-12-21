# Retained history outside current library discovery

Status: scoped implementation and Linux qualification complete. Advances D11–D13 and K09 in the
original three-layer program; the forty requirements remain active.

## User outcome

Editor settings → Automatic cleanup → Review retained copies → Retained version
history lists saved native and Markdown history locations, including former
locations of moved notes, deleted notes and notes outside the current library.
Each entry shows its validated latest title, version count, time and available
historical source paths. A historical path is not evidence that a live note
exists there. Native snapshots identify their document, not its former filename;
the interface does not invent one. Storage paths are secondary details.

Selecting a history uses the existing age/latest review, explicit selection,
cancel and permanent-delete confirmation. At least one latest version remains.
An independent `historyAllLocations=false` setting extends an enabled automatic
history policy to all saved history locations. Existing profiles keep the old
current-library scope unless the user explicitly enables this option.

## Ownership and limits

The existing HistoryRetention owner discovers canonical owned directories and
reuses validated native snapshots and SourceHistory snapshots/location context.
The original preview/apply/resume operations, repository queue, filesystem guards,
module drain, Settings revisions and cleanup journal remain authoritative.
A canonical history namespace may be passed as the existing review path; it
never serves as a live document destination. Snapshot bytes, versions, digests,
age and latest protections are rechecked by the existing deletion owner.

Discovery is bounded to 10,000 locations and pages of 50. Each location retains
the existing 10,000-snapshot bound; deletion retains the existing 100-version,
256 MiB batch and 1,000-version automatic-pass bounds. Damaged/symlinked
locations remain errors and are not selected. Standalone location context blocks
new all-location admission; the original interrupted journal alone may complete
snapshot-first deletion. A failure can leave earlier successful batches removed;
an automatic pass is not an atomic workspace-wide transaction.

Current files, recreated source paths, attachment bytes, drafts, undo, Trash,
remote history and provider objects are outside this operation. Empty history
directories are retained. Unknown filenames are not classified as disposable.
All-location review is storage management, not a new orphan-document recovery or
cross-namespace deduplication system. It neither infers live source ownership from
historical paths nor merges histories that happen to share titles or content.

## Qualification

Verify missing native/Markdown sources, moved/unlisted histories, source
recreation, independent opt-in, stale selection, original interruption/restart,
orphan context, corruption, symlinks, pagination, exact kept/current bytes and
media. Exercise original Host transport and desktop controls, cancellation,
automatic policy persistence, continued save/undo/redo, restart and EN/dark plus
ZH/light/narrow presentation. Retain failing evidence and exact build boundaries.

## Verified boundary

Build 108 matches all 691 recorded inputs and 930 outputs. All 23 affected
history/retention domain cases and three original Host/settings cases pass.
Desktop run 146 passes all four workflows: retained history locations, existing
automatic retention, original explicit cleanup with a killed Host, and historical
Markdown media after outside moves and application restart. The new workflow
also verifies cancellation, refusal of a changed selection, independent policy
enablement, preserved current files/media, continued autosave/undo/redo and
configuration persistence. Ten engineering gates pass (74).

Independent evidence checks confirm exact unchanged moved native/Markdown files
and attachment bytes, exact reopened writing, and a protected remaining version
in both reviewed history locations. Three new final screenshots were inspected;
the original automatic-policy screenshot was also reviewed. Thirty-one prior
records and the preceding import evidence remain unchanged. All owned private
desktop processes are stopped. Evidence is consolidated in
`.artifacts/retained-histories-progress.json`.

The existing large-chunk/module-directive build notices and private-desktop
accessibility service limitation remain; this is not native Wayland, screen-reader,
Windows/macOS or sustained-use acceptance. No model inference or daily-profile
change was used. Broader storage retention, orphan-document restoration UX and
complete three-layer writing acceptance remain open.
