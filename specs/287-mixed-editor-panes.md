# Mixed native and Markdown editor panes

Status: scoped Linux acceptance complete for one Markdown/source pane beside one
native document pane. The full three-layer program remains active and incomplete.

## User outcome

A native block document and an ordinary Markdown/source file can remain visible
and editable together. Clicking a pane selects its existing contextual toolbar;
reading, undo, saving and attachment operations retain their original owners.
The layout, focused format, document identities and each editor's reading position
survive module/application restart. Either side can close without closing its
underlying documents or discarding pending source drafts.

## Ownership

Extend the original DocumentSession view metadata with an optional source slot.
Keep the existing stable native slots, buffers, ProseMirror histories and source
controller. A source slot hosts that original controller, including its current
file and retained buffers; there is no duplicate file writer or copied document.
Native navigation in a mixed layout uses the existing native pane. Source
navigation uses the existing source pane. Explicitly showing a native document in
the other pane returns to the existing two-native layout. Hidden native provider
callbacks cannot mutate a source-occupied slot.

The active format selects the single shared toolbar. Each mixed pane shows its
own local status. Existing adaptive panes stack when the available width cannot
support side-by-side editing. Closing the inactive side must not switch focus
before applying its close action.

## Acceptance

Verify actual file saves, independent edits and undo, same/native layout changes,
source reading, manual source drafts, links between formats, module/application
restart, reversed surviving slot identities, narrow Chinese/light presentation
and retained positions. Exercise real keyboard and pointer actions; merely finding
a mounted textbox does not prove the requested file has opened. Retain all failed
runs and exact build/source boundaries. Original domain, renderer/Host/scenario,
locale, Harness/API/Slot checks and affected desktop workflows remain required.

This increment joins the existing native and source owners. Multiple simultaneous
CodeMirror panes, including same-file source peers, remain part of the wider view
work; this source-slot implementation must not be represented as completing that
work or the complete three-layer program. Cross-format inline dragging, complete
synchronization, publication and collaboration also remain open.

## Implementation evidence

- Build 01 completes in `.artifacts/mixed-editor-panes-build-01.log`. The first
  desktop attempt fails because the test selects the compact settings menu item
  while its visible wide-layout toolbar counterpart is available. The test now
  uses the visible control; the failure remains in `mixed-editor-panes-desktop-01.log`.
- Desktop run 02 passes the mixed-format journey: decoded local image, exact
  BOM/CRLF source bytes, both editors' edits and independent undo/redo, manual
  draft recovery, reading mode, module/application restart, closing both sides,
  reversed surviving slots and Chinese/light stacked layout. Three screenshots
  in `mixed-editor-panes-desktop-run-02` were inspected. This initial journey does
  not establish both panes' independently retained scroll positions; that check
  is being added to the same workflow.
- All 551 editor domain cases pass in `mixed-editor-panes-domain-04.log`, before
  adding the single-source hidden-owner assertion. That added assertion fails
  in `mixed-editor-panes-hidden-owner-01.log`: the session still allows a retained
  native slot to authorize module edits while a single source view occupies it.
  The rendered block's existing disposal checks remain separate. Fix and
  revalidation of the session authorization boundary are required.
- Renderer, Host and corrected scenario type checks pass at this boundary.
  Original locale (2,671 messages), Harness, shell, API and Slot gates also pass.
  The expanded build-01 regression passes all eleven affected desktop workflows
  in `mixed-editor-panes-regression-01.log`; it precedes the later corrections.

Inputs and compiled outputs for this boundary are recorded in
`mixed-editor-panes-inputs-01.json` (230 files) and
`mixed-editor-panes-compiled-01.json` (822 files), under `.artifacts`.

## Qualification corrections

Build 02 adds the single-source module-edit guard. Its 19 affected domain cases,
renderer types and both original module-block/pane-layout desktop regressions
pass. The strengthened mixed journey fails in runs 03 and 04: after module
navigation and restart it returns to Markdown paragraph 27 instead of the
visible paragraph 7. Run 04 records the live scroll geometry and retained draft
before hiding, after hiding, after disabling and after reopening. The visible
scroll precedes the debounced persistence; once hidden, the canvas has no usable
geometry and retains its older anchor.

The original controller now captures lightweight source viewport metadata on
scroll, maps it through source transactions and consumes it at the existing
debounced/lifecycle persistence boundary when the view is hidden. It does not
serialize a document on every scroll or add another file writer. A cached capture
belongs to its original view and is cleared on state/view replacement.

A separate domain reproduction (`mixed-editor-panes-hidden-tab-01.log`) shows
that closing a native tab hidden by the single source view could select another
native tab. Closing that hidden tab now retains the source surface. The mixed
native status footer also derives reading state from its native slot instead of
the focused Markdown file; the desktop journey checks both its label and actual
editability.

Build 03's new viewport cache guard initially dereferenced an absent cache when
no view was mounted. Both the domain run and renderer types reject it. Build 04
corrects the guard before any desktop acceptance on that source. All 23 affected
domain cases pass in `mixed-editor-panes-domain-07.log`. Final desktop and
renderer/scenario revalidation remain open at this checkpoint; failed runs and
type outputs remain retained.

## Final build-04 acceptance

- `.artifacts/mixed-editor-panes-domain-08.log`: all 552 editor domain cases pass,
  including the new hidden-tab and hidden-provider reproductions and original
  source-viewport mapping/recovery cases.
- `.artifacts/mixed-editor-panes-desktop-05.log`: the expanded mixed-format
  desktop journey passes, including retained Markdown paragraph 7 and native
  paragraph 4 through module/application restart, exact files, independent undo,
  manual drafts, reading protection, native status/editability, closing either
  side, reversed slots and closing a hidden native tab without replacing source.
- `.artifacts/mixed-editor-panes-regression-02.log`: all six final-build journeys
  pass: independent module blocks, pane layout, retained document tabs, Markdown
  reading, the complete mixed-format journey again, and source reading through
  outside edits, font changes, restart and narrow layout. The earlier eleven-case
  regression remains build-01 evidence, not a final-build full-suite claim.
- Renderer and scenario types pass in `mixed-editor-panes-renderer-05.log` and
  `mixed-editor-panes-scenario-06.log`. Host types passed before the later
  Client-only corrections; Host source and shared file formats are unchanged by
  those corrections. Final locale, Harness, shell, API and Slot checks pass.
- Three final-build screenshots from desktop run 05 were inspected: dark/wide
  mixed panes, Chinese/light stacked panes and the surviving native pane.
  `mixed-editor-panes-final-validation.json` confirms all 230 scoped source inputs
  and 822 compiled outputs match build 04, and all seven private desktop launchers
  are terminal with no owned process-group members remaining. Failed fixtures
  remain retained. No daily profile, model configuration or frozen release changed.

This advances D17/D18 and fixes the related module-view boundary. It does not
complete multiple simultaneous source views, the wider platform/input/performance
qualification, any entire program layer, synchronization, publication or
collaboration. All original requirements remain in the program and current audit.
