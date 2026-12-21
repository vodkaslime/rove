# Writing pane headings

Date: 2026-12-14. Status: scoped Linux desktop acceptance complete; full program incomplete.
Part of the active, incomplete [document editor program](199-document-editor-program.md).

## User behavior

A split writing pane uses its editable document title as its heading. It no
longer repeats that title in a separate horizontal toolbar. The shared document
tabs continue to switch and close documents. Closing a pane only removes that
view; its document, unfinished source draft and recoverable content remain.

The pane close button sits beside the editable heading, including long wrapped
titles. Empty panes retain the same keyboard-operable close control. After the
heading scrolls away, **Document actions → Close editor pane** closes the active
pane without first scrolling back to the top. Focus returns to the surviving
editor, retaining its caret, undo history and reading position. Reading panes
receive title focus without enabling editing.

Each heading retains an accessible status indicator for upload, saving, pending
source changes, unsaved edits and errors. The indicator reserves its small space
so ordinary autosave does not shift the title or close control. Tabs retain error
and dirty indicators, add upload/save indicators, and include pending source state
in their tooltips. The active document's existing footer keeps its complete save
and recovery controls. A neutral top edge identifies the active split pane without
adding another row. Focusing a title or content activates its pane; focusing or
pressing an inactive pane's close control does not activate it first.

## Ownership

The change is confined to the existing document panel and scoped CSS. Pane slot
keys, DocumentCanvas identity, retained BlockNote/ProseMirror views, original
selection and history ownership, local autosave and source-draft recovery stay
in their existing owners. The source editor keeps its existing shared toolbar.
No model calls, daily profile changes or alternative runtime are involved.
All labels reuse the original English and Chinese locale dictionaries.

## Acceptance

- Measure actual heading/close geometry in side-by-side dark panes and stacked
  Chinese/light panes. Long titles wrap without clipping or overlapping controls.
- Close an empty pane with the keyboard and resume typing in the surviving editor.
- Edit both documents, verify actual local files, retain an inactive source draft,
  close that pane, and undo/redo in the survivor.
- Close a scrolled active pane from the shared action menu and retain the other
  pane's viewport and keyboard focus.
- Disable/re-enable the editor and restart the application; retain source drafts
  and actual saved text through the original recovery path.
- Regress same-note independent editing, scrolling, conflicts, source editing,
  reading, responsive layouts, library navigation, appearance and native dragging.
- Inspect desktop screenshots and qualify types, locales and original Harness,
  shell, API and Slot boundaries on the tested product build.

## Evidence and remaining scope

The new journey is `tests/document-pane-layout-desktop.spec.ts`. Evidence is kept
under `.artifacts/writing-surface-*`; the new journey retains its failed workspace.
Build 01
removes the duplicate pane header and integrates heading controls. The first
desktop run passes independent-pane recovery, but exposes two test assumptions:
the document switcher is in the toolbar at wide widths, and the title's second
ancestor is no longer the scroll container. Tests now use visible entry points
and the actual tabpanel. Shared-pane closure uses the action menu when scrolled,
so the test does not first overwrite the position it intends to retain.

Run 02 passes the complete new journey and existing responsive native/Markdown
journey. Run 03 passes all nine affected regression cases: native drag/history,
two external-update/merge journeys, library layout, reading, shared panes, source,
document tabs and appearance. Together with run 01's independent-pane case, all
twelve distinct affected desktop workflows pass on the unchanged product build.
The three new-journey screenshots (dark side-by-side, Chinese/light stacked and
recovered source draft) have been visually inspected. The legacy shared-pane
fixture deletes its temporary workspace; its first-run failure screenshots and
HTML were copied into run 01's evidence before future runs could replace them.

Renderer types, all four changed scenario files, 2,634 English/Chinese messages,
and original Harness/shell/API/Slot checks pass. No full domain-suite or new
performance qualification is claimed for this presentation increment. All 232
product input hashes and 816 compiled artifact hashes still match build 01. All
three private desktop launchers are terminal, with no remaining processes in their
owned groups. Exact checks, failed attempts and source boundaries are recorded in:

- `.artifacts/writing-surface-verification-01.json`
- `.artifacts/writing-surface-checks-01.json`
- `.artifacts/writing-surface-scenario-types-02.log`
- `.artifacts/writing-surface-source-inputs-01.json`
- `.artifacts/writing-surface-compiled-01.json`
- `.artifacts/writing-surface-changed-inputs-01.json`
- `.artifacts/writing-surface-process-audit-01.json`

This increment improves the daily writing surface; it does not complete input,
format interoperability, cross-format/window history, performance, retention,
synchronization, publication, collaboration or the full three-layer program.
