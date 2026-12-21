# Independent document panes and recovery

Date: 2026-12-11. Part of the [complete editor program](199-document-editor-program.md).
This extends [structured document tabs](203-document-tabs-and-position.md).
This checkpoint originally left simultaneous views of the same document open;
[same-document panes](206-same-document-panes.md) now extend that behavior.

## Interaction

Document actions now include Split editor. The new pane starts with a compact
document chooser. The library, tabs and keyboard switcher act on the focused pane.
Two different notes can stay visible and editable together. Clicking or focusing
a pane makes its document the target of the existing toolbar, outline, history,
search and file actions. Each pane keeps its own editor, caret, scroll and undo.

Wide editor areas place the panes beside each other. Narrow areas stack them.
Pane title/close controls appear only while split. Closing a pane keeps its note
open in the tab collection and does not discard or interrupt its pending save.
Both assignments and the active pane restore through the original Client Store.

At this checkpoint a document had one visible pane per editor module. Choosing a
note already visible in the other pane focused that pane. The later
same-document increment allows both panes to edit it simultaneously; distributed
collaboration remains a separate program requirement.

## Document ownership

Each open document has a DocumentBuffer. It owns the canonical record, read
version, editing generation, local revision, save timer, in-flight write and
conflict/recovery state. DocumentSession owns the library, open-document set,
navigation and pane assignments. These are editor-domain objects, not a second
runtime, module loader, Settings database or authorization layer.

Editing callbacks identify their document and generation. An inactive document
can receive a valid edit; an obsolete generation or closed document cannot write
to another note. Pending writes retain later typing in the same buffer. Other
buffers continue saving independently. All actual writes use the original Host
filesystem version guard and existing document repository.

Navigation no longer waits for the previous note to save successfully. A failed
save stays attached to its own tab, which reports that it needs attention. Closing
that document still requires a successful save or an explicit recovery action.
If closing an inactive failed tab is refused, the UI focuses that note before
offering recovery, so Save a separate copy cannot target the wrong document.

Move, Trash and historical restore retain their per-document revision guards.
They cannot consume edits belonging to a different focused pane. An operation
on one note does not suspend autosave in another. A recovery copy replaces only
the corresponding pending buffer; the outside file and other pending notes remain.

## Recovery and retained positions

Pending recovery now stores all dirty documents in `rove.documents.pending.v2`.
The earlier single-document value is read when no v2 state exists. Recovery data
is imported synchronously by the session constructor. Stopping a module before
any editor view has been opened, or during the first asynchronous library read,
must not erase existing drafts or overwrite the saved pane layout with an empty
one. Malformed recovery entries remain retained and reported alongside valid
drafts. Canonical files remain authoritative; recovery supplements their guarded
writes.

The module owner retains all undurable drafts through disable/re-enable on the
same page. Before-unload checks inspect every document, including drafts hidden
behind a clean selected pane. Restart checks each recovered file version separately;
one conflict cannot overwrite or hide another draft.

An acknowledged background save advances that document's saved-position version
even when its canvas is unmounted. External reloads change the editing generation
and do not bless an old position. Native contenteditable focus uses ProseMirror's
public view-focus method to restore its retained selection. The library reuses
unchanged summaries and avoids extracting every open document's text on each
keystroke in another pane. Large-document performance is not yet qualified.

## Verification scope and remaining work

Controller tests exercise independent pending writes, edits during a write,
closing a pane during saving, two conflicting drafts across restart, undurable
background drafts through module teardown, shutdown during initial loading,
stopping before any editor view is mounted, and malformed recovery entries.
The original late-navigation tests now assert that navigation succeeds while the
prior draft remains in its own buffer; stale-generation and loss-prevention checks
remain in place.

The desktop journey checks actual files, two visible editors, independent undo,
two external conflicts, module disable/re-enable, app restart, targeted save-copy,
closing a failed background tab, and Chinese/light/stacked panes. The existing
tab-position journey remains a regression test. Final run records belong in the
program ledger.

The subsequent [editor lifetime and attachment increment](205-document-editor-lifetime-and-attachments.md)
addresses async completion after hiding a canvas and recovery after Host revocation.

The subsequent same-document increment addresses local synchronized views and
independent undo/selection. Still open: arbitrary
mixed-content selection restoration; OS input-method and full accessibility checks;
forced-crash/power-loss qualification; cache memory measurements; all other pending
requirements in the original three-layer program. No cloud model, daily profile
or frozen runtime is involved in these deterministic editor checks.
