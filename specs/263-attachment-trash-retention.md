# Attachment Trash retention and permanent deletion

Status: scoped Linux desktop acceptance complete; the complete three-layer editor
program remains active and incomplete.

Recoverable attachment cleanup retains reviewed and captured copies. This
increment completes disposal inside the existing attachment Trash: review all
ages or copies older than a selected age, select individual records, inspect the
retained byte total and explicitly delete those copies.
Default to keeping everything. Do not add a background scheduler or global
attachment-provider garbage collector.

Use original Remote guards, editor owners, repository serialization and filesystem
policy. Preview and deletion both require complete reference coverage. Saved
documents, histories, other recovery records, live drafts and undo keep their
referenced paths protected. Ignore only the selected Trash record's own reference.
Recheck the complete selection before deleting any payload, and recheck references
between records. A stale manifest, changed captured bytes, incomplete scan,
unknown leaf or symlink refuses deletion. Only fixed payload names owned by the
record may be unlinked; never recursively delete a caller-supplied path.

Record admitted deletion in the existing manifest before unlinking payloads.
Interrupted records remain visible with their remaining downloadable copies.
Resumption requires a fresh preview and explicit selection; never automatically
resume permanent deletion. Remove the manifest only after its payloads are gone.
An empty owned directory left by interruption contains no recoverable content.
Unlinking a restored copy's extra Trash hard link must leave the restored file
intact. Report bytes removed from Trash, not guaranteed physical space: outside
hard links and open file descriptors may keep storage allocated.

Acceptance requires actual filesystem tests for unreferenced deletion, referenced
and incomplete refusal, stale captured writes, policy/symlink/unknown-file checks,
restored hard links, partial interruption/restart, cancellation and original shared
provider preservation. Use generated Gateway codecs and actual desktop flows for
review, cancellation, deletion, restart, continued editing, EN/ZH and narrow panes.
Retain failures, exact product/build boundaries and owned-process evidence. No
model inference or daily-profile changes are needed.

History/document-Trash/recovery-original retention remains part of the program;
this increment completes attachment-Trash disposal without discarding those
owners or claiming broader retention, synchronization or collaboration complete.

## Implemented behavior

Open **Document attachments → Attachment Trash → Manage retained copies**.
Review all ages or copies older than 7, 30 or 90 days. The initial age is 30 days;
reviewing never selects or deletes records. The existing panel shows protected
records separately from eligible copies. Select entries, choose **Delete selected
copies…**, then explicitly confirm or cancel. Closing the panel cancels pending
work through the existing Remote lifetime. Reopening never resumes deletion.

The generated Remote methods retain cross-window holds and the original repository
serialization. Each preview captures manifest and payload versions, SHA-256
digests and exact byte lengths. Selection admission checks every record before
the first removal. Saved documents, retained histories, other recovery, live
drafts, undo and direct links to Trash payloads remain protected. Unknown files,
symlinks, incomplete scans, policy restrictions and changed previews refuse the
operation. Batches are limited to 100 records and 1 GiB of retained copies.

The original guarded filesystem write records `deleting: true` before unlinking
the fixed owned payloads. Payloads and the manifest are checked again immediately
before unlinking. This retains the existing trusted, path-checked filesystem
scope; it is not an atomic transaction against arbitrary hostile filesystem
writers. Interrupted records expose whatever reviewed/captured copies remain.
Shared immutable attachment-provider objects are outside this deletion scope.

The UI clears stale selection after a failed deletion, refreshes remaining files
and provides one busy/completion status. Restored workspace hard links remain
usable. Reported bytes describe removed retained copies, not guaranteed physical
disk-space reclamation.

## Acceptance record

Final product build 03 and all 426 editor tests pass. The full suite uses Node
test concurrency 2. Original generated Gateway integration, renderer/Host/scenario
types, EN/ZH, Harness/shell integrity, API and Slot checks pass. All ten affected
desktop cases pass on build 03: the two dedicated journeys in desktop attempt 02
and eight recovery/regression cases in attempt 03. The latter covers interrupted
deletion, attachment library/repair, native/source undo ownership, configurable
folders, local media and Markdown resources. All 334 recorded build inputs still
match; the additional interrupted-recovery desktop test is recorded separately.

The source/evidence manifest is
`.artifacts/attachment-trash-retention-validation.json`. Logs are
`.artifacts/attachment-trash-retention-tests-01.log`,
`.artifacts/attachment-trash-retention-remotes-final.log`, and
`.artifacts/attachment-trash-retention-desktop-{02,03}.log`.
Final type and original-gate logs use the same prefix and `-final.log` suffix.
Earlier fixed-path regression artifacts were copied to
`.artifacts/attachment-trash-retention-prior-regression-evidence/` before reruns.

The dark and 520-pixel Chinese/light confirmation screenshots in
`.artifacts/attachment-cleanup-desktop-jOs7GN/` and interrupted-copy screenshot in
`.artifacts/attachment-retention-recovery-desktop-v2M9LY/` were visually inspected.
The exact private desktop process-group/config audit records no live owned
processes in `.artifacts/attachment-trash-retention-process-audit.json`.
Daily profiles and model settings were not changed; no inference ran. Existing
private portal/AT-SPI/session teardown and build chunk-size warnings remain in
their logs and are not represented as warning-free execution.

The dedicated final-build single-window and two-window journeys pass. They cover
age review, cancellation, stale descriptor writes, explicit permanent deletion,
preserved restored bytes, application restart, continued autosave and disconnected
owner refusal. A separate desktop journey opens the output of the actually killed
repository Host: the interrupted entry remains visible, its reviewed bytes can be
downloaded, restart preserves its manifest, and only a fresh selection and
confirmation complete deletion. The controlled Host interruption occurs through
the original repository filesystem provider, rather than claiming an arbitrary
Electron crash has been sampled at precisely that point.

Earlier desktop attempt 01 is retained with both failures. The single-window
fixture truncated an open file without resetting its position before a repeated
write, adding leading NUL bytes; repeated writes now use an explicit offset. The
two-window flow deleted its selected copies but exposed simultaneous checking and
completion status elements; the panel now exposes one status. Neither failure
was resolved by extending timeouts or removing the required file checks.
