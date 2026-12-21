# Unified Markdown content insertion

Status: qualified scoped Linux increment; complete three-layer acceptance remains open.

Advance the daily D04/D05/D06/K08 writing chain by exposing existing attachment,
link, web-card and reusable-fragment operations through the Markdown block menu.
Primary panes and private Markdown suggestions retain their original ownership.
All forty requirements in specs 199/200 remain active and incomplete.

## Product contract

Searchable actions open the existing pickers/forms with the originating document,
pane and slash range captured. Opening, cancelling or failing a picker keeps the
authored request. Successful application replaces the request through original
source transactions/history, with exact unrelated source bytes and existing
autosave/manual preferences. Unsupported or unavailable owners do not advertise
working actions. Native-only blocks remain outside portable Markdown.

Attachment uploads retain replacement ranges in original import receipts. Range
mapping follows outside edits; edits touching the request invalidate the target.
Successful imports consume the request once, including multiple files. Failed,
cancelled, recovered and redirected imports retain original receipts, resources
and explicit insertion-point recovery. Private media never writes the underlying
file before original suggestion acceptance.

Existing link validation, reusable conversion review, file/Host authorization,
resource ownership and lifecycle remain authoritative. No second picker catalog,
history engine, model route or persistence store is introduced.

## Qualification required

Test ordinary and private insertion, cancellation, failure/retry, stale document
and pane targets, multiple media, exact source, undo/redo, local saving/restart,
mixed-format reuse and original link completion. Run actual private desktop
workflows, inspect EN/ZH presentation, and preserve previous immutable validation
records. Broader nested insertion, OS input/accessibility/performance and complete
three-layer acceptance remain separate work.

## Implementation ownership

The original completion override exposes four optional actions alongside the
fifteen portable block snippets. Each action requires its originating view and
registered owner. Acceptance validates the current request, selects it without
editing source, and opens the original form or picker. Existing Wiki completion
remains in the same primary override.

Attachment receipts optionally retain a bounded replacement range and its exact
text. Original source fields map outside edits and invalidate touching edits;
completion consumes the range once and advances other queued receipts. Peer
transactions carry the same consume effect. Private draft synchronization uses
the completed original receipt state, keeping media out of the primary source.
Failure and restart reuse the original upload/import queue and retained receipts.

The original web-card form and reusable picker accept private destinations.
Private destinations capture view, document, selection and draft identity, check
again after asynchronous validation, and dispatch through their existing draft
history. Cross-format reuse retains the original conversion review and source
version guards. Content insertion enforces the suggestion size limit before
closing its form; ordinary typed invalid drafts remain recoverable under the
existing policy. No parallel primary edit is used for private suggestions.

Shared source transformations preserve unrelated raw bytes, original BOM and
mixed endings. Web edits retain the original minimal change and redo selection.
Multiline fragments keep separators and an editable paragraph after closed
blocks; inline fragments keep ordinary inline behavior.

## Retained failures and corrections

- The first renderer check rejected a React `onCancel` prop on a file input and
  untyped completion callback arguments. Native input cancellation now uses an
  installed/removed event listener; callback types are explicit.
- The extracted web transaction initially lost the original redo caret behavior.
  The existing web regression reproduced it; the original minimal raw-source
  transform and explicit selection-history step are retained.
- Desktop run 01 exposed two fixture assumptions: Markdown links use the existing
  angle-bracket destination syntax, and the private media fixture assigned hidden
  input files without activating a captured picker. The former has exact source
  expectations; the latter now clicks the existing attachment button and uses
  its real file chooser. Capture-less private picker events are refused.
- Runs 02–05 exposed source-title corruption after cancelling and reopening a
  web form. The retained pre-apply DOM evidence in run 05 shows the subsequent
  request typed over the first heading. The card transformation itself passes an
  independent captured-range test. The panel's bare content-DOM focus call did
  not preserve CodeMirror selection after the native dialog closed. It now uses
  the original source view's `focus()` through its pane owner.
- A separate boundary test reproduced continued typing inside closing syntax
  when block insertion reused existing following line breaks. Shared web/fragment
  transactions now place the caret beyond the retained separators. Private
  insertion retains that caret through its original selection history.

None of the failed desktop runs qualifies the new content-insertion journey.

The strengthened desktop run 06 confirmed that calling `focus()` alone did not
restore the cancelled selection. Web captures now retain the original cursor;
original primary-pane focus restores it only while the captured document/revision
still match. Fragment actions retain the same original snapshot. Private forms
use their captured draft/view instead. Inputs focus after `showModal()`.

Runs 07/08 then caught a separate modal-dismissal race: a scheduled animation
frame could run before React committed removal of a modal preview, leaving the
source inert and losing immediate follow-up typing. Primary and private focus
handoff now runs after that DOM commit. The desktop test waits for actual source
focus before continuing and retains the exact expected file, undo and redo.
Run 09 completes the full new journey on build 05. Run 10 strengthens it with
same-file pane attachment replacement and exact shared undo/redo; its result is
recorded separately. Build 04's missing type-only import was corrected before
build 05 and the subsequent renderer check passes.

Run 10 passes five workflows but fails the original private table-link path and
web-card presentation assumption. The generic private insertion helper's added
selection step closed the cell's editing state; it is now limited to web/fragment
insertion, leaving the original link/cell focus transaction authoritative. The
web fixture's saved source retains all three cards: its caret selects the next
card's source after switching modes. The strengthened presentation assertion
moves to the heading before counting all cards, respecting original live/source
selection behavior. Build 06 includes both corrections; run 11 records the final
complete regression result. Failed runs remain available.

## Qualified evidence and remaining scope

Immutable record: `.artifacts/content-insertion-validation.json`.

- Production build 06: 557 unchanged captured inputs, 916 matching output files,
  and no post-build production or test changes.
- All 130 affected logic/Host cases in ten files pass in
  `.artifacts/content-insertion-logic-07.log`.
- All seven distinct final-build Linux desktop workflows pass in run 11:
  unified content insertion, original block insertion, links, local resources,
  reusable content, private structural suggestions and web cards. The new journey
  checks actual local image decoding, exact source/undo, both reuse formats,
  changed-source refusal, private-file isolation, real file choosers, restart,
  Chinese/light presentation and attachment replacement across two file panes.
- Renderer and scenario types, 3,100 EN/ZH entries and original patch/Harness/API/
  Slot/shell checks pass. The consolidated gate record retains the initial
  nonexistent scenario-config attempt and its corrected seven-workflow check.
- Five final-build screenshots were inspected. Private desktops have stopped;
  daily desktop settings and previous immutable milestone records are preserved.

This does not qualify every platform, input method, accessibility path, long-term
resource/performance budget or full Notion/Obsidian parity. Nested Markdown menu
insertion and direct web-card widget presentation inside the private suggestion
editor remain outside this increment. Original independent suggestion review is
retained. All forty requirements in specs 199/200 remain active and incomplete.
