# Direct native block dragging between document panes

Date: 2026-12-14. Status: implemented with scoped Linux acceptance; the editor program remains incomplete.

## Product requirement

Use the existing block handle to move native content directly between visible
document panes. Show its insertion boundary before release; Ctrl, Meta or Alt
copies instead. Existing nesting, column contents and empty documents are valid
destinations. Preserve original media, unknown module data, authored references,
automatic local saving and complete undo. A cancelled, stale or unavailable drop
must never remove the source selection.

Different panes showing the same document remain ordinary structural edits with
the existing autosave and undo controls. Cross-file moves use the original
transfer journal, recovery and history. Neither operation needs an extra modal
destination picker. Menu-based transfers remain available for unopened documents
and format conversion.

## Implementation

- An ephemeral, session-owned browser drag carries only an opaque token. Selected
  IDs and revision signatures stay in memory. No document or attachment contents
  are serialized into the custom drag payload or retained by the status notice.
- Selection capture follows the original handle's dragstart. It reads complete
  ProseMirror nodes within the actual half-open range. The initial desktop test
  reproduced upstream `getSelection()` including an unselected following sibling;
  the exact range prevents moving that adjacent paragraph.
- Window-capture handlers run before the upstream document-capture handler, which
  otherwise independently schedules deletion of a cross-view source selection.
  Rejected Rove drops cannot fall through to that handler. Ordinary same-canvas
  dragging and external file intake retain their existing owners.
- The existing passage map supplies before/after and nested positions. The
  insertion marker names move/copy, and edge scrolling follows the destination's
  actual scroll owner. Successful drops focus the inserted passage after the
  original pane synchronization, without adding a selection change to history.
- `dropDocumentBlocks` flushes original native buffers, checks both captured
  targets and delegates cross-file work to the existing preview/apply planner.
  Its lifetime/revision check runs under transfer locks without mistaking its
  own operation lock for an external edit. Same-note changes use original
  structured proposals and native undo rather than a separate file journal.
- Cross-file progress, errors, Continue and Undo appear inside the existing
  document status footer. The normal saving indicator remains visible. Same-note
  drops keep the existing native undo control instead of adding a second control.
  Mod+Z can undo a completed cross-file drop while its participating documents
  remain unchanged; later typing retains native history ownership.
- Shared English and Simplified Chinese resources provide the new messages.
  Original Settings, Cordis/Harness runtime, filesystem policy, attachment
  ownership, recovery and module disposal remain authoritative.

## Acceptance

1. Actual mouse dragging moves only the selected mixed group, retaining its nested
   image and opaque provider data. Both files and backlinks change appropriately;
   Undo restores their exact previous bytes and the original attachment.
2. Ctrl-copy leaves source files unchanged, creates new identities, inserts into
   an existing group and supports immediate keyboard undo after destination focus.
3. Escape, readonly destinations and an external edit during dragging preserve
   the source and unrelated files. Invalid IDs, drafts, unavailable panes and
   stopped sessions are refused through the existing guards.
4. Existing columns, empty documents and two views of the same note remain valid.
   Same-note moves/copies synchronize both views, autosave and undo their original
   structure; autosave timestamps retain their ordinary behavior.
5. Restart preserves moved content and actual image bytes/pixels. Original Block
   transfers history can undo the operation after restart.
6. Chinese/light presentation remains readable and undoable at 520 pixels wide.
   Original column dragging, menu transfers and actual file-manager drops retain
   their existing desktop workflows.

## Evidence

- `document-drag-domain-01.log`: all 20 transfer domain/Host/Client cases pass,
  including the three added drop-orchestration cases. They exercise original
  runtime/filesystem writes, nested media and opaque data, original-file undo,
  same-note edit receipts, source drafts, invalid selections, late availability,
  related manual Markdown drafts and stopped sessions.
- `document-drag-domain-full-01.log`: all 514 editor domain/Host cases pass on
  build-01 inputs. Subsequent changes affect only `document-drag.tsx`, its CSS
  and `document-panel.tsx`; this is not a final-source full-suite result.
- `document-drag-desktop-01.log` retains the real following-sibling selection
  defect, its screenshot and private workspace. Build 02 fixes exact selection
  capture and adds destination focus. The initial full drag journey then passes
  in `document-drag-desktop-02.log`.
- `document-drag-desktop-03.log`: original menu transfers, native columns and
  actual Nautilus drops pass on build 02. The strengthened drag journey reads a
  same-note file before the existing autosave finishes. Its screenshot already
  shows the correct change in both panes and the pending-save state. The test
  now waits for actual saved content. That evidence and workspace are retained.
- Build 03 compacts transfer feedback into the original footer, retains visible
  saving state, uses the existing same-note undo control and retains only small
  revision signatures in drag notices. `document-drag-desktop-04.log` passes all
  **nine final-build desktop journeys**: direct drag, original transfers,
  columns, shared panes, four writing/clipboard/search cases and actual Nautilus
  file intake. The strengthened drag journey covers nested/column/empty targets,
  same-note move/copy, immediate keyboard undo, source changes, cancellation,
  readonly refusal, original-file history undo after restart, actual image bytes
  and rendering, and Chinese/light presentation in a 520-pixel app window.
- Final renderer/scenario types pass in `document-drag-renderer-types-04.log`
  and `document-drag-scenario-types-03.log`. `document-drag-final-checks.json`
  records passing Host types, i18n, original Harness/shell integrity, API/Slot
  freshness and all three original Slot cases. All 2,632 EN/ZH messages pass.
- Three final screenshots were inspected: the dark completed move, a column
  insertion marker and Chinese/light narrow presentation. The latter also has
  a terminal beside the editor, so the editor itself is narrower than the app;
  its footer wraps and retains reachable Undo. Broader narrow writing comfort
  remains an editor-program requirement, not a claim from this screenshot.
- Product inputs are recorded in `document-drag-source-inputs-03.json`; compiled
  artifact hashes are in `document-drag-compiled-03.json`. Exact source/build
  boundaries, logs, documentation, failures and the process audit are consolidated
  in `document-drag-verification-01.json`. Private profiles/workspaces were used;
  daily settings and models were untouched. No build ran during desktop tests.

## Remaining boundaries

This increment covers native block handles between document panes in one module
session/window. Direct native/Markdown transfers, cross-window dragging,
text-selection dragging, broader multi-selection and edge-scroll qualification,
other platforms and broader accessibility remain open. Menu-based cross-format
transfers retain their existing conversion limits. Continued-transfer keyboard
undo and further undo/redo integration also need broader qualification.

The full three-layer program remains active and incomplete, including writing
quality, interoperability, large-library performance, retention, synchronization,
publication and collaboration. Scoped drag acceptance does not establish parity
with Notion or Obsidian.
