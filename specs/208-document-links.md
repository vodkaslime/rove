# Internal document links and backlinks

Date: 2026-12-11. Status: implemented for the scoped local Linux workflows below;
the full document-editor program remains incomplete.

## User behavior

- Type `[[` or choose **Link to document** from the slash menu. Search results
  distinguish identically titled documents by path. Inserting a link is undoable.
- Hover a link for the current target title, text excerpt and path. Open it in
  the current or other pane; Ctrl/Meta-click and middle-click use the other pane.
- **Document actions → Backlinks** lists saved source passages with pagination.
  Selecting a passage opens its source block and reveals collapsed ancestors.
- Changing a target title or moving its file preserves references. Authored link
  labels are retained; previews show the current title. Missing targets and
  duplicate document identities produce visible errors without changing content.
- Ordinary rich-text clipboard operations retain internal links, including undo.

## Ownership and representation

Links use `rove-note:<document-id>` with an optional encoded block fragment.
References are extracted from inline links, nested blocks and table cells, not
arbitrary metadata or URL-looking text. The existing version-indexed library owns
resolution and backlink queries. The original Host filesystem verifies returned
identities; ambiguous IDs are excluded from ordinary resolution.

Navigation captures the originating pane across asynchronous reads. A moved
target with a pending local draft is not silently substituted. Ordinary buffers,
undo, guarded saving, original Settings, private RPC and Cordis lifecycle remain
the owners of their existing responsibilities.

The renderer accepts validated internal links and the installed BlockNote
package's published external protocol list. Unsafe or malformed schemes are not
treated as document links. Reading-mode previews omit link mutation controls.

## Evidence

| Record | Result and boundary |
| --- | --- |
| `.artifacts/document-links-tests-03.log` | 53 editor tests pass, including reference extraction, duplicate identities, external moves, pagination and asynchronous navigation |
| `.artifacts/document-links-desktop-03.log` | Scoped Linux link journey passes: completion, insertion, undo/redo, preview, backlinks, pane navigation, rename/move, restart and unavailable/ambiguous targets |
| `.artifacts/document-links-regressions-01.log` | 19 editor/terminal/layout desktop journeys pass on the link product source |
| `.artifacts/document-links-desktop-04.log` | Final targeted journey passes with actual system-clipboard copy/paste/undo, preview-button navigation and visible errors; original clipboard restored |
| `.artifacts/document-links-desktop/01-link-preview.png` | Settled dark preview screenshot visually inspected after waiting for popup opacity |

The initial desktop attempts exposed transient duplicate suggestion-menu DOM
during slash-to-link handoff. Both native popover transition options now use an
immediate handoff, and the final journey waits for the actual selectable result.
The first domain-test attempt lacked the original filesystem policy fixture;
that fixture was corrected before the 53-test run.

## Remaining scope

Links are workspace-local identities. Backlinks index saved content, excluding
pending drafts; external modifications appear on another query or Refresh.
Preview is an excerpt, not an embedded rich document. Optional block-link syntax
and source jumps are foundations, not completed block/section-reference authoring
or transclusion. Cross-workspace export, graphs and collaboration remain separate
work. Narrow tabs and contextual-panel crowding remain visible UI gaps.

Tests use source builds and temporary profiles/workspaces. No model inference,
daily-profile mutation, frozen runtime update or packaged-release qualification
is implied by these records.
