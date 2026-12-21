# Direct web cards in private Markdown suggestions

Status: qualified scoped Linux increment. Complete three-layer
acceptance remains open; all forty requirements in specs 199/200 remain in scope.

## Contract

Private live Markdown suggestions display and edit the original inert bookmark
and supported media cards, including cards nested in lists and quotes. Source
mode retains authored HTML. The existing card form, metadata fetch service,
explicit player loading, translations and source presentation remain the owners.

Each private view owns its mounts independently of primary source panes. Card
changes commit through the private draft and its original raw-source/history
owners. They never edit the underlying body until a posted suggestion is accepted.
Reject changed source, selection, draft or permissions before applying a modal.
Cancel preserves the draft and restores focus. Unknown HTML remains source.

Reuse the existing renderer and player rather than introducing a second card UI,
network route, document model, persistence store or editor runtime. Mode changes,
closing the draft and module disposal release widgets and players. Unrelated
typing must not restart a mounted player. Keep primary card editing independent.

## Qualification

Run actual isolated Linux desktop workflows for direct and nested card editing,
exact undo/redo, continued typing, cancellation, stale modal rejection, primary
and private independence, draft restart, rich review and exact acceptance. Verify
explicit load/unload and cleanup on source switching and draft closure. Inspect
English/dark and Chinese/light presentation. Run relevant original content,
attachment, table and web-card regressions, build and ownership/locale gates.
Preserve previous immutable evidence and report only the qualified increment.

## Implementation and qualification notes

The original `MarkdownWebViews` now uses a shared, surface-local portal hook.
Primary panes still register through `EditorController.renderWebCards`; private
views use their own CodeMirror field and captured draft callback. The private
content-target union carries the existing multiline card target instead of
forcing it into a slash replacement receipt. Card edits use the original raw
source transaction and explicit private selection-history route.

The hook resets its mounts when React reactivates its layout lifecycle, preventing
retained portals during effect replay. Source and mode changes destroy the
original widgets; player behavior remains in the existing `WebPlayer`.

The first desktop run reached both direct private cards. Its later assertion
incorrectly assumed switching the primary Markdown mode leaves the discussion
panel open. The test now reopens the retained private draft through the ordinary
panel action. This fixture failure and its screenshot remain in run 01.

Run 02 also exposed a fixture geometry assumption: the existing discussion overlay
covers the primary card's right edge. The independent-primary check now focuses
its original button and uses Enter; ordinary primary pointer editing is covered
by the original web-card regression. Runs 03/04 then isolated an existing form
label problem: the prepopulated description textarea contributes text to its
wrapping label. The shared form now supplies the same localized description as
an explicit accessible label, with populated-field assertions for private edits
and the original primary form. Run 04 retains the diagnostic DOM/ancestor record.

The complete new journey passed on build 03/run 05, but its inspected final
screenshot exposed a further original-owner defect: accepting a suggestion edits
both the body and its serialized decision. Mapping the caret through that combined
source diff could place it inside discussion JSON, which live mode then correctly
revealed as selected source. Exact file checks alone did not catch this poor
writing experience.

`changeMarkdownComments` now maps the writing caret through the body change and
the separate metadata change, then supplies it to the existing whole-source
transaction and selection-history route. Body and decision still form one
undoable source edit. Added checks cover selected and neighboring passages,
metadata-only resolution, undo/redo and recovered caret location. The desktop
journey now requires compact discussion presentation after acceptance, redo and
restart, then verifies all accepted cards in the original primary renderer.

Build 04/run 07 passes the strengthened new journey, including compact discussion
metadata after acceptance, redo and restart; the inspected final screenshot now
shows the accepted cards. The two older discussion workflows stop on fixture
issues: restored module activation can finish between the Enable visibility
check and click, and the empty replacement source reader includes the maintained
slash placeholder's DOM text. The fixtures now require either a completed Enable
click or an actually enabled Open view, and omit only `.cm-placeholder` nodes
when reading source. Production behavior is unchanged by these fixture fixes.


## Qualified evidence and remaining scope

Immutable record: `.artifacts/private-web-validation.json`.

- Production build 05 retains 565 unchanged captured inputs and 918 matching
  output files. No post-build source or test changes are included in this claim.
- All 106 affected logic cases in seven files pass in
  `.artifacts/private-web-logic-04.log`, including original comment/suggestion,
  web/content/container/media and live-source owners. Earlier test iterations
  remain retained; the initial caret assertions were corrected to read the
  original recovery draft rather than a nonexistent summary-snapshot property.
- Eight distinct final-build Linux workflows pass in runs 08/09: new private web
  cards, original discussions, text suggestions, structured suggestions, web
  cards, content insertion, nested insertion and visual-table media. Checks cover
  private source/file isolation, exact undo/redo and acceptance, actual restart,
  cancellation and an injected selection race, independent primary card editing,
  supported-frame load/unload, unchanged playback during neighboring typing,
  source switching, closure, rich review and EN/ZH presentation. The final new
  workflow explicitly checks compact metadata after acceptance, redo and restart.
- Ten gates pass: renderer/scenario types, 3,100 EN/ZH entries and original
  patch/Harness/API/Slot/shell checks. Four final-build screenshots are inspected.
  Prior immutable evidence remains intact and all private desktops are stopped.

The frame test uses deterministic supported-player content; it does not establish
real-service eligibility or playback. The original discussion overlay can cover
primary card controls; simultaneous editing is qualified through its keyboard
route, and ordinary pointer editing through the original web workflow. Nested
widget indentation/empty parent markers, broader card export fidelity, input,
accessibility, sustained performance and cross-platform acceptance remain open.
No local inference, model calls or daily desktop profile changes were made. This
increment does not establish complete Notion/Obsidian parity; all forty original
requirements remain in the active three-layer program.
