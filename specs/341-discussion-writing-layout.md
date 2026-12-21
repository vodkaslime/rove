# Writing beside discussions

Status: qualified scoped Linux increment. All forty requirements in
specs 199/200 and complete three-layer acceptance remain active and incomplete.

## Contract

Native and Markdown discussions occupy space beside the original writing surface
instead of covering its text, media and controls. Wide individual panes use two
columns; narrow panes stack the source and discussion surfaces. Each surface
scrolls independently, and the discussion close action remains visible while
scrolling. Closing restores the full writing area and its keyboard focus.

Adapt to each editor pane, including split layouts, rather than using the window
width alone. Keep the original native discussion portal, CodeMirror/BlockNote
instances, selection/history, private draft, source bytes, attachment and player
lifetimes. Width changes and panel visibility must not remount a writing editor,
change document content, discard a draft or restart an active media player.
Native hidden discussion composers retain their existing lifecycle.

Use shared CSS grid layout and container queries; do not add a competing layout,
document, persistence or editor runtime. Keep all product strings in the original
EN/ZH resources. No project/task management concepts are introduced.

## Qualification

Exercise native and Markdown writing with an open discussion, including actual
pointer interaction with previously covered primary controls. Verify nonoverlap,
usable geometry, independent scrolling, reachable close controls, draft/source
isolation, original undo and recovery. Resize wide/narrow and split individual
panes, preserving editor identity and playing media. Inspect actual EN/ZH and
dark/light desktop screenshots and run the relevant original discussion,
structural-suggestion, source-media and pane regressions.

Nested Markdown widgets currently replace their source after authored list/quote
markers and leave detached marker lines. This remains a separate original
presentation-owner gap; solving panel geometry does not qualify nested layout.


## Desktop findings and implementation boundaries

The first actual desktop run reproduced horizontal overflow in the private native
formatting toolbar. Its original control now wraps within the structural-panel
container width; quoted passage buttons also include padding inside their width.
The first source workflow found that appearance reconfiguration recreated the
web-card StateField. The original controller now retains that field for the
registered renderer, releasing it through the same renderer disposal. No new
player, editor, persistence or layout owner is introduced.

Language changes are a separate boundary: the maintained CodeMirror view calls
`setState` when its phrases change and redraws widgets. Web players unload on that
path. The test explicitly separates locale presentation from layout/theme player
continuity, rather than claiming language changes retain playback. The initial
combined locale/theme expectation failed and remains in the retained run evidence.
The first split-source fixture also assumed the workspace retained its standalone
accessible name after activating an empty native pane. The final fixture follows
the existing workspace toolbar and actual pane activation instead.

## Qualified evidence and remaining scope

Immutable record: `.artifacts/discussion-layout-validation.json`.

- Production build 05 retains 570 unchanged captured inputs and 918 matching
  output files. No post-build source or test changes are included in this claim.
- All 116 affected logic cases in eleven files pass in
  `.artifacts/discussion-layout-logic-03.log`, covering original native/source
  discussions, private drafts, structural suggestions, panes and web cards.
- Eleven distinct final-build Linux desktop workflows pass in run 08: two new
  native/Markdown discussion layout journeys, original native/source comments,
  native/source structural suggestions, private/source web cards, independent
  native panes, shared native panes and mixed source panes. The new journeys
  assert nonoverlap and usable dimensions, actual primary-card pointer editing,
  independent discussion scrolling, sticky closure and restored focus/full width,
  retained editor and iframe identity, unchanged frame request counts through
  resizing, theme changes and split-pane activation, exact private source/file
  isolation, full draft recovery after actual restart and EN/ZH dark/light layouts.
  The original private-web journey now uses the primary pointer action directly.
  Earlier runs 04/06 failed the source reading-position check. Run 05 added
  snapshots and happened to pass, but waiting for settled wheel input alone did
  not resolve run 06. The original reading-anchor sample could skip a clipped
  leading glyph row. Sampling one pixel inside the visible edge retains that
  passage. Run 07 passes the full source-pane workflow on build 05; run 08 repeats
  it with the complete affected regression. Both failed runs remain retained.
  Run 08's outer command received SIGTERM (143) while the isolated process group
  continued. Its original inner result and test log were collected after actual
  completion; the private group had already exited, and the recovery collector
  restored prior evidence and verified no owned processes remained. The outer
  launcher summary was not produced and has not been fabricated. The source of the outer signal is unknown. The immutable record
  preserves this supervision boundary rather than claiming the original outer
  launcher completed normally.
- Ten gates pass: renderer/scenario types, all 3,100 EN/ZH entries and original
  patch/Harness/API/Slot/shell integrity. Six final-build new-workflow screenshots
  are inspected. Prior immutable evidence is preserved and private desktops stop.

Frame content is deterministic and tests the original supported-player lifecycle;
real-service eligibility/playback is not established. Native/Markdown source
acceptance and original undo paths are covered by their original regressions.
Actual screen-reader use, other OS/input paths, sustained performance and full
three-layer acceptance remain open. The narrow discussion header, instructions
and filter still occupy substantial space before the composer; further compact
presentation remains useful. Nested Markdown widget indentation and detached
markers remain separate unfinished presentation work. No model inference or daily
desktop profile changes occur. All forty original requirements remain active;
this checkpoint does not establish complete Notion/Obsidian parity.
