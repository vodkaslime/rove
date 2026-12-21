# Personal memos

This document records the first implementation and its historical verification.
The card redesign, current interactions and new validation are tracked in
[Memo cards implementation](401-memo-cards-implementation.md).
Its former autosave and draft-recovery behavior has been removed by
[explicit memo submission](405-memo-explicit-submission.md).

Memos is an optional built-in module: one quiet stream for short writing and dated
notes. It has no task status, projects, boards, calendar modes or separate agenda.
The top composer captures a thought; entries edit in place and save automatically.
Date, time and reminder are optional attributes of the same memo. Longer writing
continues to belong in the editor.

The personal library belongs to the local application profile, not a conversation
or working folder. Enabling Memos in another workspace opens the same library.
The original Harness Storage Domain and JSON backend own schema validation,
durable writes and shutdown. No model call is needed for activation or ordinary
editing. Data is local; no cloud synchronization is implied.

The installed Host/Client source uses the original Cordis module runner. Opening
a view does not grant a new runtime; closing it does not disable the module.
Activation acquires a service lease. The first lease registers native Agent
tools; the last release retracts them and stops reminders. Tools check that their
calling workspace has an active lease. Other modules may acquire their own lease
through the same service. All callers share one ordered mutation lane, immutable
records and revision guards. Failed persistence does not publish a success.

Creation uses an idempotent UUID. Edits require the observed memo revision.
Conflicts retain local writing and offer explicit recovery; background refresh
never overwrites a draft. Deletion is reversible, retained in an inline Recently
deleted disclosure. Restoring clears the old reminder. No automatic purge runs.
Draft recovery uses the original Client Store's local persistence. Draft changes
emit `rove/client-draft-changed`; the desktop integration requests its existing
Electron browser-storage flush after the original mirror completes. No draft
content crosses this event or the native flush IPC. This reduces crash losses,
without promising recovery of in-flight keystrokes or failed storage writes.

Date-only entries retain their calendar date. Timed entries retain an explicit
instant and IANA zone. Reminder delivery is independent of the open memo view;
it requires a running app and active module. Reopening shows missed reminders.
In-app reminders remain until dismissed. Desktop notifications are an optional
enhancement where the browser grants permission; they are not an OS wake alarm.

The module contributes to the existing application search and view-scoped find.
Results navigate to the precise memo. English and Simplified Chinese use the
shared locale dictionaries; all surfaces follow the current Dark/Light theme.
There is no external MCP server or memo CLI in this release: the built-in Agent
uses the original tool registry directly. MCP export can later adapt this same
service without a second data store or execution mechanism.

Acceptance covers capture, autosave, crash/restart recovery, concurrent Agent and
UI edits, revision conflicts, deletion/restore, dates/time zones, due reminders,
global search, keyboard/IME, narrow layouts, localization and module disposal.

## Verification

Linux source-desktop verification on 2026-12-18:

- `pnpm --filter @rove/memo test`: six cases pass, including the real original
  tool registry and dynamic Host runner, disk persistence and restart, revision
  conflicts, calendar validation, reminder claiming and inspection discovery
  without opening personal content.
- `pnpm --filter @rove/memo typecheck`, desktop type checks, desktop-scenario
  types and real-model-scenario types pass. The desktop build and shared
  English/Chinese copy verification pass.
- `pnpm exec playwright test --config tests/desktop.config.ts tests/memos-desktop.spec.ts`:
  the complete desktop journey passes. It covers capture without focus theft,
  multiline writing and the IME Enter guard, inline autosave, dates/times,
  view/global search and repeated reveal through a local filter, delete/restore,
  concurrent-writer recovery, reminders with the view closed, normal restart,
  actual desktop SIGKILL recovery, disable/re-enable and Chinese/light/narrow
  presentation. Dark and narrow screenshots were reviewed; no renderer errors
  occurred. The IME guard test dispatches composition events; it is not a native
  OS input-method qualification.
- `tests/real-model/memos.live.ts`: one actual approved cloud Responses journey
  passes. Two Chinese requests create, find, read and edit one memo, confirmed
  both in the visible module and canonical tool log. It uses no local inference.

The first forced-exit test exposed Chromium's deferred draft commit. Its failure
is retained in `.artifacts/memo-desktop-final.log` and
`.artifacts/memo-crash-before-fix.md`. Reusing the existing desktop storage flush
corrects the same unchanged process-kill journey; the passing result is
`.artifacts/memo-desktop-recovery.log`. Core results are in
`.artifacts/memo-unit.log`, and cloud evidence in `.artifacts/memo-cloud-01/`.
The final lease-waiter cleanup additionally passes the core lifecycle tests.

These are source-build Linux checks. Native notification delivery, macOS/Windows,
packaged installation and external MCP clients are not qualified here. In-app
reminders are verified; they require Rove and the module to remain running.
