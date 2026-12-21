# Automatic local document retention

Status: scoped implementation and Linux qualification complete. Advance sustainable local
storage through the existing history, Trash, repository, Settings and module
lifetime owners. The full three-layer program remains active and incomplete.

Offer independent opt-in policies for old history versions and document Trash.
Defaults retain everything. History age and a minimum latest-version count work
together. Trash age never authorizes removing unfinished moves/restorations,
changed captured writing or legacy native copies without an original-byte receipt.
Current documents, drafts, undo, local attachments and remote/provider objects are
outside this operation. Completed restoration originals remain a separate gap.

Use the original guarded preview/admission/journal/unlink owners, in bounded
batches with room for ordinary saves between batches. Run in the background after
module activation and daily while enabled; explicit policy changes/run-now can
start a pass. Setting changes, folder changes, Disable and disposal cancel/drain
the previous pass. Interrupted cleanup still requires the existing explicit
continuation; neither restart nor an automatic pass resumes it implicitly.

Expose policy, running/completed/attention status, actual removed counts, preserved
copies and manual review entry points in the existing editor preferences. Use the
same checked Settings revision and public module configuration routes as other
editor capabilities. Keep translated narrow layouts compact and understandable.

Qualify actual native/Markdown history and Trash bytes, disabled defaults,
age/latest protection, changing captured originals, legacy manifests, malformed
records, policy/lifetime cancellation, interruption/restart and independent saves.
Verify actual desktop policy changes, autosave/undo, restart, EN/ZH and narrow
presentation, affected original regressions and original gates. Private profiles
only; no model inference is required.

## Implementation boundary

`DocumentRetention` owns only scheduling and cancellation for one enabled editor
module. It calls the original repository's serialized history/Trash operations,
using the same checked Settings registry as synchronization. The initial delay is
30 seconds, policy changes schedule a check after one second, complete passes
repeat daily and bounded remaining work repeats after one minute. Disable,
configuration/folder changes and disposal drain the old pass. No startup view,
replacement runtime, filesystem provider or persistent scheduling database is added.

Each pass removes at most 1,000 history versions and 1,000 Trash entries. Original
100-entry/256-MiB admission batches yield the repository queue between operations,
so ordinary file saves can continue. Histories belong to currently discovered
native/Markdown notes; orphan and former-location namespaces are not silently
compacted. Original pending cleanup journals stop fresh automatic admission and
remain available for explicit continuation.

New native Trash manifests record the exact pre-capture byte digest. Automatic
review requires that receipt and unchanged captured bytes. Legacy manifests remain
manually reviewable. Markdown automatic review independently compares both original
and captured payload digests with its original receipt. Later writes and unfinished
move/restore entries stay retained. Admission repeats the automatic eligibility
check before the original journal and unlink sequence; ordinary manual review and
restoration retain their existing contracts.

The collapsed preferences section exposes separate policies, positive day limits,
latest-version protection, progress/counts, explicit Run now and existing manual
review controls. Polling observes external Settings revisions without overwriting
the user's draft. Original Inspect discovery documents the controller methods.
Completed restoration originals, global history compaction, attachment/provider
retention and broader filesystem/platform concurrency remain requirements of the
full program.

## Qualification

`automatic-retention-domain-05.log` passes all 58 final-source logic/Host cases,
including the original history, Trash, file organization, source history and
attachment-retention suites. The new cases cover disabled defaults, timer-driven
cleanup, age/latest protection, exact preserved writing, changed/legacy copies,
policy withdrawal, folder changes, malformed records, read-only policy and
interruption requiring explicit continuation by a new owner. The original Host
Settings route verifies checked revisions and independently configured policies.
`automatic-retention-sync-02.log` passes two actual-WebDAV regressions covering
offline divergence, remote deletion, native rename/edit conflicts and original
Trash preservation.

The large mixed-history case starts with 1,100 old Markdown versions and three
eligible native versions. The first pass removes exactly 1,000 versions; the next
removes the remaining 103. Current writing and its latest version remain intact,
and an ordinary file save completes between batches. The retained baseline
`automatic-retention-scale-baseline-01.log` reproduces an initial 1,003-versus-1,000
defect. Limiting each selection to the remaining pass budget fixes it; scale run
02 and the complete final-source domain run pass.

Desktop build 03 has 281 matching source inputs and 858 matching compiled outputs.
`automatic-retention-desktop-04.log` passes the complete new Linux journey on that
build. Actual UI configuration removes six old versions and two Trash entries,
retains three unverifiable/changed copies and a recent copy, and preserves exact
native, Markdown and attachment bytes. Original manual review works. Actual source
paste, autosave, undo and redo pass. After restart, saved policies remove a newly
aged entry through the real 30-second activation timer without Run now. Outside
Settings changes cause stale-revision refusal; Reload adopts the new values.
Both final screenshots have been inspected, including Chinese/light at 700px.
There are no page, console or model-request errors in the new journey.

All four original history, document-Trash, file-organization and appearance
desktop workflows pass in `automatic-retention-desktop-03.log` on preceding
build 02, including actual killed-Host cleanup recovery. They were not rerun after
the final repository selection-budget correction; only the new complete journey
was rerun on build 03. Final Host, renderer and expanded scenario types pass.
Original Harness, shell, API and Slot checks pass, and the locale check covers
2,935 complete EN/ZH messages.

Domain run 03 and desktop run 01 retain a reproduced original JSON-boundary
failure from returning `nextRunAt: undefined`. The product now omits that optional
property; original Harness validation remains unchanged. The initial scenario
type check retains a corrected read-only fixture omission. All four native
desktop launchers have terminal results, prior evidence hashes remain unchanged
and no owned private processes remain. No inference or daily-profile changes were
used. `.artifacts/automatic-retention-final-validation.json` records final hashes,
accepted builds/runs, inspected screenshots and the retained failure boundaries.

This completes the scoped opt-in local policies. Orphan/former-location history,
completed-restoration originals, attachment/provider retention, broader
concurrency/platform quality and the full three-layer objective remain open.

Follow-up [322](322-restored-document-copies.md) adds separate review, guarded
downloads and an independent opt-in policy for completed Markdown restoration
copies. Its qualification and remaining scope are recorded separately; this
checkpoint's historical source/build evidence is unchanged.
