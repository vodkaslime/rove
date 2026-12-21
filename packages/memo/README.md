# Memos

Open **Modules → Memos → Enable → Open view**. Memos is one responsive board of
small personal cards. Write a thought, keep a screenshot, or add a reminder. It
has no projects, task statuses, calendar navigation or separate agenda.

The board opens on your memo entries. Click **New memo** in the header to open
a fresh writing dialog. **Create memo** submits a new card; **Save** submits edits
to an existing card. Ctrl/Cmd+Enter also submits. Enter inserts a line.
**Cancel**, the close button and Escape discard unsubmitted input. Closing the
view, disabling the module or exiting Rove also discards unsubmitted input.
There is no autosave, persisted draft or draft recovery. Titles are optional.
The compact editor uses Rove's existing BlockNote
engine for emphasis, links, lists, checklists, headings, quotes and code. Cards
preview the same Markdown, let you select text and follow links, and support
checking list items directly. Longer notes offer **Read more**.

Paste or drop images/files, or use **Add attachment**. Images have an in-app
preview; files can be downloaded. A memo holds up to 20 attachments of at most
32 MiB each. Selected files stay in memory until submission. Original Harness
storage owns uploaded bytes; the memo is committed only after all its attachments
upload successfully. A failed submission keeps the open form available for an
explicit retry or cancellation. It never retries in the background. Duplicate
submissions are blocked; retrying creation uses the same memo identity.

Pin, tint and label a card without moving to a management screen. The same board
can show Archive or Recently deleted. Archive pauses reminders; deletion is
recoverable. Restore clears old reminders. There is no automatic purge. Search
matches titles, writing, labels, attachment names and captured sources.
Ctrl/Cmd+F uses Rove's current-view search; Ctrl/Cmd+Shift+F includes all modules.
Search can reveal archived notes and clear local filters when necessary.

The bell offers **In one hour**, **Tomorrow morning**, **Next week**, or a custom
date/time. Optional daily, weekly, monthly and yearly reminders follow the named
IANA zone and their original calendar anchor, retaining wall time through DST
and month-end dates. Ambiguous or nonexistent custom local times need a different
time or explicit zone. Snoozing keeps the recurrence anchor; dismissing advances
the next occurrence. Reminders work across Rove while the app and module are
running, including when the memo view is closed. Missed reminders remain on
reopening. Desktop notifications additionally need platform permission. Memos
does not wake a closed app or synchronize to a cloud calendar.

The library belongs to the current application profile, shared across folders
and conversations. Original Storage Domain writes `storage/rove_memos.json` in
the application's data home. Existing records gain additive card defaults;
identities and writing are preserved. Unsubmitted fields and selected files live
only in the open form. Retired browser draft records for the active workspace
are discarded without replaying them or changing saved memos. Concurrent UI/Agent
edits keep the current form open and offer **Use latest** or **Keep mine as a new
memo** instead of overwriting newer content. Shutdown may wait for a submission
already in progress but never starts one.

The library menu exports a ZIP containing a JSON manifest, readable Markdown and
exact attachment bytes. The complete expanded bundle and ZIP each have a 32 MiB
limit; export individual cards for larger libraries. Import validates the bundle,
preserves existing writing and makes stable copies for conflicts. Retrying an
import skips previously imported records, preserves distinct notes with identical
text, and never rearms reminders. File selection and download use ordinary file
dialogs; there is no manual path form.

While Memos is enabled, terminal actions offer **Save selection to Memos** and
**Save screen to Memos**. The editor's selection/document extensions offer
**Save to Memos**, with a quiet confirmation that keeps the editor open. Captured
notes retain source identities and an excerpt. **Open source** returns to an
available terminal/editor; a missing source leaves the captured copy readable.
These actions need no model call. Disabling Memos removes its capture actions,
search provider, view, notifications and workspace lease; saved data remains.

## Agent and module API

The enabled module contributes `memo_list`, `memo_read`, `memo_create`,
`memo_update`, `memo_delete`, `memo_restore`, `memo_archive`, `memo_unarchive`,
`memo_dismiss`, `memo_snooze`, `memo_export` and `memo_import` to the unchanged
Harness tool registry. No MCP setup is required for the built-in Agent. Updates
patch only supplied fields, preserving omitted writing, media and metadata. Read
the latest revision before changing an existing note. The calling workspace
must have an active module lease; the last disabled instance withdraws the tools.

Other Host modules may inject `roveMemos`, call `open(workspaceRoot)`, and own
`close(info.lease)` through a Cordis effect. `snapshot` and `watch` read changes;
`mutate` implements the same guarded operations as UI/Agent writes. `export` and
`import` use original attachment references. `src/types.ts` and `src/schema.ts`
are the authoritative contracts. The original inspection registry exposes
`platform:host`, `provider:Memos`, `method:contract` without opening personal data.
The reviewable `module/` Host/Client source owns activation, RPC and presentation.
There is no replacement runtime, external MCP server or memo CLI.

## Verification

Run `pnpm --filter @rove/memo test` and `pnpm --filter @rove/memo typecheck`.
After `pnpm desktop:build`, run
`pnpm exec playwright test --config tests/desktop.config.ts tests/memos-desktop.spec.ts`.
The opt-in `tests/real-model/memos.live.ts` journey uses only the approved cloud
configuration in `tests/real-model/README.md`.
See `specs/405-memo-explicit-submission.md` for the current submission contract
and `specs/401-memo-cards-implementation.md` for the card design.
