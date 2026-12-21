# Attachment storage review and retention

Status: storage-review increment accepted within the Linux scope below; retention
and cleanup remain in progress. The complete editor program remains active.

Users need to understand document storage and safely reclaim space without losing
media needed by drafts, history, Trash or interrupted operations. Retain original
Harness attachment storage, filesystem policy, Settings and Cordis lifetimes.

## Required workflow

1. Inventory managed workspace assets and ordinary linked resources, identifying
   saved documents, drafts, historical versions, Trash and operation recovery.
   Before/after snapshots and captured late writes all count as uses. A failed,
   bounded or unreadable scan must remain visible and prevent deletion.
2. Review storage totals and files with no recorded uses. This is a scoped
   observation, not authorization to delete: other windows, undo buffers, removed
   libraries and outside consumers may still depend on an asset.
3. Before a cleanup preview becomes actionable, account for all active editor
   owners, pending uploads, unsaved source/native drafts and undo-held resources.
   Rescan before mutation, reject stale identity/digest/policy and use recoverable
   custody with no-replace restoration through existing filesystem owners.
4. Provide explicit retention for history, Trash and recovery originals. Preview
   the affected versions and bytes; preserve referenced content and interrupted
   work. Verify restart, outside writes and late writes through held descriptors.
5. Offer explicit final deletion only with complete reference coverage and a
   reviewed retention decision. Never recursively remove a user-selected path.

The immutable shared attachment provider has read/write/host-path APIs but no
delete API or complete cross-session reference enumeration. `fileHostPath` is not
permission to unlink provider objects. Workspace asset copies and the provider's
shared objects have different owners. Global provider garbage collection must
remain with that owner and cannot be inferred from one document library.

## Current increment

Complete missing inventory inputs first: single-file moves, block transfers,
before/after and captured snapshots of batch moves, repair recovery, other
configured editor scopes and retained source drafts. Preserve all other readable
references when a recovery record is corrupt. Show the storage footprint and
filter files with no recorded uses in the existing attachment library.

No cleanup/delete action is accepted by this increment. Steps 3–5 remain required;
this is a necessary reference-integrity correction, not retention completion.

Acceptance requires real filesystem tests for every recovery source, corruption,
restart, source drafts and cross-scope libraries; a desktop storage-review journey
with actual bytes, EN/ZH and a narrow pane; affected editor regressions and original
type/locale/API/Slot/Harness checks. Use temporary profiles and no model inference.

## Storage-review acceptance

All 372 editor tests pass on build-03 product source, including eight retention
cases with actual filesystem corruption, late writes through held descriptors,
cross-editor roots and retained source drafts. The final affected desktop run
passed ten of eleven journeys. The remaining Markdown resource journey failed
because it read PDF pixels after canvas creation but before asynchronous painting.
The original reader hides its canvas until rendering completes; the failure
screenshot already shows both correctly painted pages and records no page or
console errors. The test now waits for visibility and polls the same required
pixel channels. Its complete targeted rerun passes against unchanged build 03.
This is eleven covered journeys across the original run and targeted rerun, not
a claim that the original eleven-test invocation passed.

Final renderer, Host and scenario types pass, as do locale/API/Slot/Harness/shell
checks and Slot tests. Dark and 520px Chinese/light storage screenshots were
reviewed. The private desktop launchers and their isolated XDG processes have
exited. Build 03 retains the existing bundle-size warning. No daily settings or
model configuration changed, and no model inference ran.

Evidence is recorded in `.artifacts/attachment-retention-validation.json`,
`attachment-retention-editor-tests-02.log`, `attachment-retention-regressions-01.log`
and `attachment-retention-markdown-desktop-02.log`. The original failure artifacts
are retained in `.artifacts/attachment-retention-pdf-failure-01/`. No deletion,
cross-window/undo coverage or full editor-program completion is claimed here.
