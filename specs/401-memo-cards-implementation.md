# Memo cards implementation

Date: 2026-12-18. Status: implemented and verified on Linux source desktop.
This implements the three phases in [the memo design research](400-memo-design-research.md)
and supersedes the visible interactions in [the first memo release](399-personal-memos.md).
The submission refactor below supersedes the original autosave and recovery
behavior; see [explicit memo submission](405-memo-explicit-submission.md).

## Product result

Memos is one responsive card board, with a small capture affordance and contextual
editing. Optional titles, rich previews, image thumbnails and restrained colors
make the saved object recognizable. Pinned notes precede a stable creation order;
UI and Agent edits do not reorder a card. Archive, trash, labels and search
filter this same board. There are no projects, task statuses or calendar screens.

New writing requires **Create memo**; edits require **Save**. Ctrl/Cmd+Enter also
submits. Enter makes a line. Cancel, Close and Escape discard unsubmitted input.
There is no persisted draft or automatic submission. An empty composer makes no
record. Reading does not
turn the whole card into a button: text selection, links, checkboxes and attachments
have their own actions. Long content has an explicit expansion. Editing retains
board state and returns keyboard focus. Hidden, mounted workspace panes cannot
open a modal dialog that blocks the rest of Rove.

The compact editor reuses the installed editor module's BlockNote engine and
styles. Both reading and writing use its Markdown conversions, with sanitized
HTML previews. Legacy plain text retains literal syntax and whitespace. The
formatting toolbar provides emphasis, lists, checklists, code, links and undo/redo;
Markdown conventions also support headings, numbered lists and quotes. Image
previews preserve the full source; files use native download behavior.

Optional reminders have quick choices, custom local date/time/zone, snooze and
calendar recurrence. Temporal preserves local wall time through DST and advances
from the original month/year anchor. Archive pauses delivery. Dismiss advances a
repeating reminder; restore/import do not rearm old alarms. The existing
running-app requirement remains explicit in the picker.

## Data and lifecycle

The original Cordis Host/Client runners, Storage Domain, attachment provider,
Client Store, application search, locale/theme and tool registry remain the
owners. The domain stays version 1 because its single-document backend requires
that version; additive defaults read legacy records without replacing the file.
No replacement sandbox, model runtime, MCP server or memo CLI was introduced.

`MemoFields` adds title, format, pin, color, labels, attachment references, source
and recurrence. Mutations retain serialized writes, idempotent creation and
observed revisions. Partial updates filter to explicitly supplied keys before
merging: schema defaults must not clear unrelated card metadata. An older watch
reply cannot roll back a newer mutation reply. The open in-memory form remains
independent of incoming Agent changes; a submission conflict offers use-latest
or an explicit keep-as-copy action.

Attachments use original immutable content-addressed files. Selection stays in
memory and uploads begin only on submission. The memo commits after all uploads
succeed. Failures stay visible in the open form until retry or cancellation;
there are no background retries or persisted pending files. Successful upload
references are reused if the same submission is retried. Legacy browser recovery
data is discarded per workspace without modifying committed memos.

ZIP export contains a versioned JSON manifest, Markdown notes and exact assets.
Imports validate all referenced bytes before publishing, disable reminders and
never overwrite an existing revision. Conflict copies use deterministic IDs so
retries are idempotent, while distinct source IDs with identical text remain
distinct notes. Each record is published directly in its final archive/trash
state within the same serialized mutation lane as UI and Agent changes. A failed
import can be retried. Attachments and expanded/encoded backup bundles each have
a 32 MiB boundary; memos have at most 20 attachments and 20,000 body characters.

## Module composition and Agent parity

An enabled Memos instance contributes terminal selection/screen capture and an
editor action through the existing extension registry. Editor capture confirms
quietly without navigating away from the editor's own dialog. Captured notes
retain root, source identities, title, timestamp, path where available, and a
readable excerpt. Source navigation uses the actual editor view identity or live
terminal tab. An unavailable source does not remove the captured copy.

The existing Agent gains twelve tools: list/read/create/update, delete/restore,
archive/unarchive, dismiss/snooze and export/import. UI and Agent operations use
the same revision guards and storage. Every card attribute is configurable
through partial updates. Tools and capture entries follow module leases;
disabling the last instance retracts them, reminders, styles and search while
preserving personal data. The original Inspect registry describes the expanded
contract without opening the library.

## Original redesign verification (historical)

The following results record the earlier autosaving implementation. They do not
describe the current submission contract; current evidence belongs to spec 405.

- Twelve core tests cover original tool registration and withdrawal, the shipped
  Host runner, disk persistence/restart, legacy record migration, concurrent
  edits, partial metadata preservation, archive, real attachment references,
  reminder claiming, snooze, DST/month-end/leap-year recurrence, exact ZIP assets,
  invalid imports, conflict copies, repeated imports and identical-content notes.
- The editor discovery regression suite has five passing tests, including the
  added view identity and unchanged explicit document-open behavior.
- Two passing desktop journeys cover rich new-note autosave, multiline/IME guards,
  formatting and history, checklists, images/files, copy recovery, label/color/
  pin/archive/trash, current/global search and repeated reveal, backup download
  and file-picker import, hidden-view reminders, snooze, ordinary restart,
  actual SIGKILL recovery, native attachment-store failures, temporary-file quota
  failure, retry/restart, source capture/navigation/fallback, and module cleanup.
  Link/code/drop, 100-line clipboard paste, long-note expansion/focus return and
  conflict-copy transfer of a failed attachment also pass. No renderer errors
  occurred. Rich-editor multiline paste uses actual clipboard events; browser
  automation fill on a contenteditable is not used as a multiline paste substitute.
- One approved cloud Responses journey makes four Chinese requests through the
  real conversation. It creates and updates a colored, pinned, labelled card,
  archives/unarchives it, then adds a weekly reminder. Canonical tool history and
  the visible card agree. No local model runs.
- Memo/desktop type checks, desktop-scenario and real-model-scenario type checks,
  desktop build and all 3,655 English/Chinese message checks pass.
- Dark/light, English/Chinese and narrow/wide screenshots are reviewed from the
  actual desktop. The IME check dispatches composition events; it is not a native
  OS input-method qualification. macOS packaging and closed-app wake alarms are
  outside this validation.

Evidence is local under `.artifacts/memo-redesign-ui/`,
`.artifacts/memo-cloud-redesign-01/`, `.artifacts/memo-redesign-unit.log`,
`.artifacts/memo-redesign-editor-discovery.log`, and the memo redesign build/type
logs. The system `/tmp` exhausted its inode quota during one early restart test;
subsequent fixtures used an isolated `.artifacts/memo-redesign-tmp/` on the
workspace filesystem. No unrelated temporary files or user profile were removed.

## Entry-first opening

The default view opens directly on the memo cards. A compact **New memo**
button in the header opens the existing native editing dialog; there is no
full-width capture field or inline composer on the board. New and existing
memos share the same rich editor and explicit submission flow. Closing discards
unsubmitted fields and selected files, then returns focus to the opener.

Every New memo opens an empty form. Creating from a filtered view clears its
filters so the new entry is visible after submission. Cards remain the main
content. An unsubmitted new form never appears as a card behind the dialog.
