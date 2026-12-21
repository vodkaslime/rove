# Explicit memo submission

Date: 2026-12-18.

## Interaction contract

The memo board displays committed entries and a small **New memo** button.
New opens an empty form. Typing, formatting, selecting files, changing metadata,
blur, waiting and ordinary Enter never create or update a memo.

**Create memo** submits a new entry; **Save** submits edits to an existing one.
Ctrl/Cmd+Enter submits, except during IME composition. Empty forms cannot submit.
**Cancel**, Close and Escape discard unsubmitted fields and files without a
confirmation or recovery entry. Closing the view, disabling the module, exiting
Rove or a crash likewise leaves only previously committed memos.

This supersedes all autosave, recovered-writing and pending-file persistence
claims in specs 399–401. The text editor's document saving is a separate contract.

## Ownership and persistence

The original Client Store owns one in-memory form. There is no persisted mirror,
save timer, draft-change event, startup replay or IndexedDB file queue. A scoped
migration deletes retired localStorage and IndexedDB records for the active
workspace. It does not alter committed records or other workspace data.

Selected attachments stay in memory, with object URLs for image previews.
Submission freezes the form, uploads files through the existing Harness provider
and then creates or updates the memo through the existing Cordis Host service.
Cancel releases file references and preview URLs. The provider's immutable shared
blobs are not deleted as part of form cancellation.

An upload or write failure keeps the current form open, clearly unsaved, for
explicit retry or cancellation. There are no automatic retries. Successful
uploads are reused within that open form. Duplicate submission shares one
in-flight operation; creation retries retain the same UUID and the Host's
existing idempotency. Existing-note writes retain revision checks; a conflict
offers Use latest or an explicit Keep mine as a new memo.

Once a submission is in progress the form controls are disabled until its result
arrives. Shutdown can await that already-started operation, but neither flush nor
disposal starts a write. Disposal aborts incomplete uploads and stops watchers.

Card checkboxes, pin/color/archive/delete actions, Save to Memos captures and
Agent/API operations remain explicit commands through the same guarded service.
This refactor does not add a runtime, storage provider or external API.

## Verification scope

Controller tests cover no writes/uploads before submission, cancellation,
disposal, in-flight guards, duplicate submission, failed uploads and lost replies.
Desktop journeys exercise Cancel, Close, Escape, Enter, blur, restart, module
disable, legacy-data removal, explicit creation/editing and attachment retry.
The retained card, search, backup, reminder, capture, Quake and popover journeys
guard the surrounding module behavior. All fixtures use isolated data and no
model inference.

Linux source-desktop results:

- All 16 memo tests pass, including four controller submission tests.
- Three memo desktop journeys, the Quake cross-module journey and the memo
  floating-controls journey pass: five distinct scenarios. The focused
  submission journey passes again after the empty-form message and obsolete
  locale cleanup, including empty Ctrl+Enter, cancellation, restart and disable.
- Memo and affected desktop-scenario type checks, the desktop build, all 3,674
  English/Chinese messages and the Harness ownership check pass.
- Actual English/dark and Chinese/light narrow-dialog screenshots were reviewed.
  The scenarios recorded no renderer errors. Native OS IME and non-Linux
  packaging were not qualified by this change.

Local evidence: `.artifacts/memo-submit-unit.log`,
`.artifacts/memo-submit-desktop.log`, `.artifacts/memo-submit-overlays.log`,
`.artifacts/memo-submit-final.log`, `.artifacts/memo-submit-build.log` and
`.artifacts/memo-submit-result.json`. Screenshot directories share those stems.
