# Floating UI across module boundaries

Date: 2026-12-18.

## Problem

A floating control can exist, have a nonempty bounding box and pass a visibility
assertion while a pane's overflow or paint containment clips it. Raising its
z-index does not remove that clipping.

The desktop reproduction covered a native selection toolbar clipped by a
side-by-side pane, the custom memo reminder form placing Apply outside the
visible area, and a document action menu in a short pane. Scrolling the last
menu item into view could scroll the surrounding editor out of view too.

## Ownership and behavior

- Native document, private block suggestion and editable comment views use
  BlockNote's public `portalElements` API. Its own themed, registered portal
  roots preserve selection, focus tracking and disposal. The target is the
  owning native dialog when present, otherwise the document body.
- Portal roots are fixed to the viewport without adding layout size. Focusing
  or scrolling a nested palette must not increase document overflow or scroll
  the workbench. Floating controllers follow the original editor mount events,
  so retained editors never query an unmounted ProseMirror view for coordinates.
- All BlockNote controllers in those views inherit that placement, including
  selection formatting, links, slash suggestions, file panels and block/table
  controls. Nested comment views establish their own portal ownership.
- Floating formatting controls use Rove's semantic theme tokens. They can
  cross a pane boundary and wrap at the application viewport width. Pane
  scrolling, clipping and container queries remain intact.
- Memo reminders, card actions and backup actions use native automatic
  popovers. The existing editor menu hook also places document actions,
  source actions, library actions and reference actions in the native top
  layer. Their DOM ancestry remains unchanged, retaining theme inheritance,
  native dialog scope and existing action handlers.
- Positioning for these popovers uses the original Harness
  `useAnchoredPosition`, including scrolling, resizing and content-size
  changes. Long menus/forms scroll within their own bounded surface. Menus
  dismiss when their trigger leaves view, when the user clicks outside, or
  on Escape. Editor menus also retain dismissal on outside focus.
- Library keyboard navigation waits for an opened menu to be positioned
  before focusing its destination. Escape returns focus to the trigger.
  Memo Escape closes the inner popover before its editing dialog.

## Audit scope

- Native document and rich comment/suggestion floating UI: common portal
  configuration corrected; editing regressions include saving and undo.
- Markdown selection controls: checked in split and narrow panes, including
  Alt+F10, format activation and immediate return to typing. CodeMirror retains
  its original tooltip ownership and positioning; no second owner was added.
- Memo reminder/form, action and backup surfaces: common popover correction;
  checks include modal editing and module lifetime behavior.
- Document/source/library/reference details menus: common top-layer correction;
  short-pane checks cover both the menu and its surrounding editor.
- Terminal and workbench action menus already use the original Harness
  `Menu` with `portal`; the writing insertion menu uses the same primitive.
- Native settings selects use browser-owned popups. Kitty mode does not
  introduce a custom interactive dropdown surface.

This is a targeted audit of these surfaces, not a claim that every third-party
module or every possible layout has been qualified.

## Verification

`tests/overlay-edges-desktop.spec.ts` uses actual Electron windows, isolated
profiles and local files. It samples button/input hit targets with
`document.elementFromPoint`, so ancestor clipping is detected rather than
inferred from bounding boxes alone. It also covers narrow and split panes,
link/color controls, theme changes, native-dialog reminders, Escape and local
formatting saves. Long scrollable palettes are scrolled before testing their
offscreen items.

Related journeys exercise rich comments, block suggestions, Markdown formatting,
visible writing controls, document library keyboard navigation, content references
and memo attachments/recovery. No model inference is needed for these checks.

Evidence is retained locally under `.artifacts/overlay-edges-*`,
`.artifacts/overlay-menus-before` and `.artifacts/overlay-related-menus`.
The native narrow-window link/color/theme check is in
`.artifacts/overlay-palette-check.log`. A local result manifest maps the
successful journeys to their logs at `.artifacts/overlay-edges-result.json`;
earlier failing reproductions remain available alongside them.
