# Same-document editing panes

Date: 2026-12-11. Part of the [complete editor program](199-document-editor-program.md).
This extends [independent document panes](204-independent-document-panes.md) and
[document-owned editor lifetime](205-document-editor-lifetime-and-attachments.md).
It is local simultaneous viewing, not cross-device collaboration.

## Interaction and ownership

Open in other pane shows the selected note in a second pane. Opening a note from
the library, tabs or switcher targets the active pane even when the same note is
already visible elsewhere. Both views share one tab, canonical document, save
queue, upload ownership and conflicting draft. Editing a title updates both.

Each pane retains its own BlockNote editor, selection, scroll position and undo
history. Undoing a local change keeps changes made in the other pane. Closing the
first pane preserves the second pane's stable identity; reopening a pane reuses
its retained editor while the document remains open. Restart restores assignments
and version-checked text positions, but does not persist undo history.

Pane closure is temporarily disabled during document navigation or recovery-copy
replacement. A pending destination cannot be redirected by removing an earlier
pane. Ordinary background saving and uploads still allow closing a pane.

DocumentSession owns at most two retained editors per open document/generation.
Its existing disposal and generation checks release obsolete editors. The shared
block archive preserves extension metadata through edits and copies. An upload
finishing in an unmounted editor still updates its original document and the
other visible pane. Original Cordis, Harness RPC, Settings, filesystem guards,
attachment transport and lifecycle remain unchanged.

## Transaction synchronization

A public ProseMirror plugin collects document-changing transactions and appended
normalization steps. The source drains this journal, converts steps through each
peer's schema, checks the peer's starting document and preflights the resulting
document before dispatch. Forwarded transactions are excluded from that peer's
local undo history; ProseMirror maps its selection and history through the steps.
Forwarded callbacks do not recursively forward or schedule duplicate saves.

This relies on synchronous local dispatch within one renderer. It does not merge
network edits, implement a new runtime, or provide a distributed collaboration
protocol. Divergence blocks further editor mutations and exposes recovery with
the source draft preserved rather than silently replacing the peer's content.
Saving a recovery copy replaces every pane containing that pending document,
while the externally changed original file remains intact.

## Qualification and remaining gaps

Domain tests exercise distinct ProseMirror schemas, mapped selections, independent
undo/redo, formatting, appended normalization, refusal of a divergent peer,
shared-buffer persistence, stable pane slots across restart and closure, and
navigation during attempted pane closure.

The desktop journey edits both views, checks bold marks, table creation and
cell edits with independent undo/redo, and checks mapped carets. It closes the
first pane, reopens its cached editor, and restarts with independent text positions
and rich content. It then delays a real image upload, switches its initiating view
to another note, edits the original note in the peer, and checks actual document
and attachment bytes. It restarts again, checks both images and retained text
carets, creates an external conflict, and recovers one shared draft into a copy
shown in both panes. Chinese/light/stacked rendering is captured separately.

The first two desktop attempts exposed a remaining reading-position problem:
image loading and a changed library width can move the viewport after restoring
a raw scroll offset. These failing records remain in the ledger. The passing
journey checks exact scroll restoration for text under an unchanged layout;
media restart separately checks loaded images and text carets. It does not
qualify stable semantic reading position through media/layout changes. D18
retains that requirement, alongside mixed-content selections, reading mode and
statistics. Narrow columns and toolbar density also remain usability gaps.

Run records belong to the program ledger. Full input-method, accessibility,
crash, long-session memory and performance checks remain open, as do the other
two layers. No model inference, daily-profile change or frozen runtime preparation
is part of this increment.
