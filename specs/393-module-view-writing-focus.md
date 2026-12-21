# Keep writing when a module view becomes available

Status: implemented and verified within the Linux source-desktop scope below.
The full three-layer program remains active.

The [forty-requirement audit](392-editor-program-current-build-audit.md) recorded
an intermittent startup navigation failure. Investigation found a deterministic
workspace defect: a module that contributes its view after the user starts writing
selects that new tab and hides the editor. The original layout library's `addTab`
defaults to selecting the tab. Rove's passive discovery passed `focus = false`
but did not pass the corresponding selection option.

This affects editor/module composition and the daily writing workflow (D01, D17,
A03–A06). It is not a new editor feature or requirement ID. The exact earlier
startup failure did not record the registration order; its cause cannot be
retrospectively proven from a screenshot alone.

## Behavior

- Passive discovery adds the module tab without selecting it over an existing
  view. The first view in a new pane is still visible, following the layout
  library's normal semantics.
- Explicit **Open view** selects the existing/new view and moves focus as before.
- Existing tabs, document buffers, saving, permissions and original Cordis/Slot
  lifetimes remain with their original owners. No focus timer or additional
  workspace state is introduced.

The change is confined to `Workspace.tsx`: passive existing-view discovery does
not select a tab; new tabs receive the library's existing `select` option.

## Reproduction and acceptance

`module-view-focus-desktop.spec.ts` loads an ordinary reviewed Client module whose
view registration is explicitly held. It opens the built-in editor, types real
text and verifies the local file, then releases the registration while the editor
has a real text selection. The scenario must retain the selected editor, focused
editable body, exact caret and unchanged file, allow continued writing, and allow
explicit opening of the new companion and return to the editor.

On build 175 before the change, the test fails because the editor tab becomes
unselected. Its actual screenshot shows the companion instead of the writing
surface. This is a controlled product failure, not a changed selector or a timed
sleep. No model inference is involved.

The final source/build inventory adds the renderer/Electron sources and this
scenario to the previous editor inventory. The earlier editor build's 755 inputs
did not include `Workspace.tsx`; its historical hashes are not claimed as a full
application source inventory. Earlier audit receipts stay byte-preserved.

## Verification

- The controlled delayed-view case fails on the preceding product because the
  editor is deselected. It passes after the correction with unchanged assertions
  for selected tab, focus, exact caret, actual-file preservation and continued
  autosave. Explicit opening/return also passes.
- Eight distinct desktop workflows pass across the new case, terminal linkage,
  module library/navigation and workspace layout. These include original terminal
  startup focus, stacked/split layouts, retained shells, docking and provider
  withdrawal/restart. Run 01 passes seven and fails one obsolete module-count
  assertion; it expected only Terminal before the saved fixture modules. The
  current library also includes the built-in editor. The exact count is corrected
  from 29 to 30, and the complete module-library journey passes in run 02.
- Builds 01 and 02 each capture 880 inputs and 1,192 outputs. The only input change
  between them is that test count/comment; every compiled output is identical.
  The seven build-01 passes therefore exercise the same product as final build02.
- Final affected scenario types and all ten original engineering checks pass.
  No additional full editor logic run is claimed for this renderer-only change.
- Seven actual screenshots were inspected: the reproduced view theft, corrected
  writing/return, the old library-count failure, retained terminal focus and the
  final narrow collection/background module. All 3,931 previous evidence files
  and 58 receipts remain unchanged. No owned private desktop processes remain.

Records: `.artifacts/module-view-focus-progress.json` and
`.artifacts/module-view-focus-verification.json`. The original failed test and
module-library mismatch remain recorded. Both private regression launchers finish
normally; the earlier audit's interrupted launchers are not relabeled.

This closes the controlled passive-registration defect. The original one-off
startup failure lacks event-order evidence, so it is not retrospectively assigned
this cause with certainty. Actual editor screen-reader workflows and sustained
mixed-media measurements remain required before complete three-layer acceptance.
