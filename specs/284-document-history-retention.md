# Explicit document history retention

Date: 2026-12-14. Status: explicit cleanup has scoped Linux acceptance.
The complete three-layer editor program remains active and incomplete.

## User outcome

Native and Markdown version history offer **Manage version history** in the
existing dialog. Review versions older than a selected age while retaining at
least one latest version. Nothing is selected or removed automatically. The
review lists titles, dates and history-file sizes.
Deletion requires a separate confirmation and cannot be undone.

Only the reviewed history payloads are removed. Live documents, attachment
files, provider objects, drafts and editor undo remain with their original
owners. Attachment cleanup still requires its separate reference review. Byte
counts describe unlinked history files, not guaranteed released physical space:
other recovery copies, open descriptors or hard links may still retain bytes.

Interrupted deletion remains discoverable in both history management and editor
settings, including when the original document moves or disappears. The original
selection is visible before explicit continuation. Starting the app never resumes
deletion. Changed, corrupt or disallowed files stop the operation and retain its
journal; no failure silently authorizes a new selection.

## Existing ownership

The original editor Host routes and repository serialization own preview,
admission and continuation. Both Client editors use the same small presentation
and typed request contract. Native requests join the original document-operation
drain; source requests join its stop drain. Host lifetime checks guard admitted
work. This adds neither a runtime nor a settings/storage replacement.

The existing `DocumentFiles` local-path and write-policy checks fence native
unlink operations, as in attachment retention. History namespaces, keys and
payload names are validated; symlinks are refused. Preview binds selected files
to filesystem versions, byte lengths and SHA-256 digests. Admission recomputes
eligibility and verifies every selected entry before creating an exclusive journal.
Continuation rechecks the entire remaining selection, current eligibility and
payload versions before removing further files. The journal is removed last.

Markdown snapshots and optional external-location context are treated together.
Snapshot-first removal can leave an orphan context after interruption. Existing
attachment inventory refuses unsafe cleanup in that state; explicit continuation
removes the matching context. Original snapshots in other historical namespaces
are separate retained copies and are not silently deleted.

Age uses the existing native revision update time and source snapshot capture
time, as displayed by each history owner. Review is bounded to 100 entries and
256 MiB per batch; at most 10,000 snapshots are enumerated per namespace. Larger
histories fail visibly rather than ignoring unreviewed files.

## Acceptance

- Actual native and Markdown snapshot removal, age/latest protection, selection
  and cancellation, unchanged live files and historical media.
- Stale selections, malformed records, unexpected paths/digests, duplicate keys,
  read-only policies and symlink refusal before deletion.
- Interrupted deletion and repository restart; snapshot/context interruption and
  conservative attachment inventory; explicit recovery after source movement.
- Original Host-template transport and lifecycle. Actual desktop controls,
  retained manual drafts and undo/redo, killed-Host journal recovery, app restart,
  Chinese/light/narrow layout and inspected screenshots.
- Relevant history, attachment and settings regressions; source/renderer/scenario
  types, complete locales and original Harness/shell/API/Slot gates.

## Verification and retained failures

Domain run 01 passes nine of ten cases. The outside-move fixture omitted the
original file identity from its read callback, so following was correctly refused.
The corrected callback uses the original filesystem version and identity owner;
run 02 passes all 33 retention, source-history, outside-location and attachment
retention cases. No identity guard is weakened.

Build 01 succeeds, retaining the existing large-chunk warning. Original Host and
authoring checks pass all five cases; product Host/renderer types, locale and
original gates pass. Initial scenario checking exposes missing type augmentations
and a union narrowing in the new fixtures. Desktop run 01 reaches selected deletion, stale refusal, preserved manual drafts
and actual killed-Host interruption. Its helper used the default workspace data
home, modifying previously migrated session data; the desktop correctly refuses
that changed legacy source at restart. The corrected helper uses its own private
data home. The original migration guard is unchanged.

Visual review of run 01 also reveals shared dialog label/input rules overriding
cleanup rows. Build 02 scopes the row and input styles; desktop geometry assertions
and the new screenshot confirm alignment. Run 02 passes both existing rich/native
and Markdown history journeys, and the new journey reaches killed-Host restart,
settings continuation and unchanged media. It then exposes a missing exact
accessible name on the age selector. Build 03 explicitly names that control,
places interrupted cleanup above ordinary settings only when it needs attention,
removes unnecessary snapshot hashes from the presentation, and fixes singular
copy. The full domain suite passes 540 cases before those final presentation changes.
The history domain and filesystem guards are unchanged at the final build.

Build 03 passes all six affected Linux desktop workflows in one serial run:
explicit history cleanup, native rich history, Markdown history, historical links
after outside moves, guarded attachment retention and editor appearance/settings.
The new journey verifies actual selected bytes, cancellation, complete stale
selection refusal, retained media/manual drafts/undo/redo, actual SIGKILL during
admitted deletion, moved-source recovery through settings and application restart.
It also checks native checkbox geometry and return focus, and the Chinese/light
620-pixel review. Three final screenshots were inspected.

Final Host/renderer/scenario types, 2,668 complete EN/ZH messages and original
Harness/shell/API/Slot checks pass. All five original Host/authoring cases pass.
Scenario runs 01–03 retain type-augmentation/narrowing/configuration failures;
run 04 checks the upstream type-only source import with `noEmit` and
`allowImportingTsExtensions`. No upstream source or product policy is changed.

Evidence is consolidated in `.artifacts/history-retention-verification-03.json`.
The recorded 225 product-source inputs and 826 compiled artifacts still match
exact hashes. All three private desktop launchers are terminal; process inspection
finds no owned processes, including the three killed fixture Hosts. Previous
failures, private workspaces, original screenshots and build boundaries are
retained. No model inference, daily-profile changes or frozen-release mutation
was used. The existing large-chunk build warning remains.

## Remaining program work

Follow-up [321](321-automatic-document-retention.md) adds optional scheduled history
cleanup for currently discovered notes through these original operations. Its
qualification and remaining scope are recorded separately; the historical evidence
above is unchanged.

This increment does not implement a background retention scheduler, global
cross-namespace history compaction, document-Trash/recovery-original retention,
remote garbage collection or remote-history browsing. Damaged operation repair
and broader concurrent-process/platform/provider qualification remain open.
Writing quality, interoperability, performance, complete synchronization,
publication and collaboration remain requirements of spec 199.
