# Editor selections for independent modules

Status: scoped Linux desktop acceptance complete; the complete three-layer editor
program remains active and incomplete.

Independent modules and original Inspect should read the user's selected text
without reading an entire document or moving the caret. A companion module should
be able to present the existing selection-action review in its own view. Reuse
the original registered editor extensions, selection transformations, proposal
review, filesystem guards, autosave preferences and undo owners.

## Contract and behavior

- `readSelection(editorId)` returns a detached native/Markdown selection snapshot,
  or `null` when no supported text selection exists. Include workspace/editor,
  live document identity/revision, path, selected passages and range metadata.
  Native ranges are editor-model positions, not source-file offsets. Reads do not
  instantiate a canvas, invoke an extension, navigate, save or clear selection.
- Original read-only `RoveEditor` Inspect exposes this same query. Saved document
  reads remain distinct and cannot supply a selection target.
- `SelectionAction` is a Client component taking a captured selection, a registered
  action ID and a close callback. It displays the existing extension invocation,
  review, rejection, acceptance and undo controls in the caller's mounted view.
  The provider must belong to the same workspace and support the captured format.
  Providers receive only selected text; no complete document is supplied.
- Opening the component revalidates the selected range, live document and native
  pane. Once captured, moving the caret does not change which text is reviewed.
  Switching document/surface/pane, editing, conflicts, owner/provider withdrawal
  or external file changes prevent stale results from committing. Closing the
  component disposes its original invocation. Re-registering a provider does not
  revive an old request.
- Accepted edits use existing local autosave/manual preferences and undo. Native
  styles, inline atoms, unselected blocks and unknown data remain owned by the
  original selection/proposal implementation. Markdown keeps unselected source,
  BOM and newline data. No model inference is required for ordinary module actions.

## Acceptance

Exercise native/Markdown selection reads, no-selection behavior, exact passages,
detached values, malformed/stale targets, wrong provider/workspace, reading mode,
concurrent edits, provider/owner disposal, existing review and full undo. A real
desktop companion must capture an actual user selection, show the original review
in its own view, accept/reject/undo, retain saved content across module/app restart
and exercise narrow Chinese presentation. Verify read-only discovery through the
original Inspect route. Preserve failures and source/build boundaries; retain
original runtime/Settings/filesystem ownership, types, locale and integrity gates.

This does not complete cross-workspace libraries, linked bundles, retention,
broader quality, publication, synchronization or collaboration.

## Implementation

Contract v8 exposes the selected-text query through the existing Client capability
and original Inspect provider. Native selections read retained BlockNote models
through `DocumentEditors.peek`; a read never constructs a canvas. Native reading
mode returns no selection. Markdown uses the existing source selection capture
and original LF-normalized offsets. Returned passages are detached from the model.

`SelectionAction` captures the original extension target once on mount. It checks
the selection's editor, document, revision, range, passages and native pane before
constructing the existing `EditorExtensionDialog`. Surface/pane guards also wrap
the original preparation, final acceptance callback and undo. The provider's
original registry and `EditorExtensionRun` retain invocation and cancellation
ownership. The Client component is trusted module UI, not an Inspect mutation or
an isolated execution environment.

The public writing-tools example now includes a workspace view. It obtains its
workspace identity from its existing Host, chooses an enabled editor, captures
selected passages on a button press and mounts the editor-owned review for its
existing uppercase/count actions. It uses shared EN/ZH copy and the original
Slot/lifecycle. The component function is captured once during activation to
preserve React identity through guarded service access. It stores no selection
or invocation across restarts.

The original extension dialog now moves keyboard focus to its close button when
the search/list is replaced by a result. Opening records the invoking control
before focusing search, and disposal closes the native dialog and restores that
control if it still exists, without scrolling. Selection-capture errors use the
same lifecycle. No committing action receives automatic focus.

## Retained failures and verification boundaries

- Scenario type attempt 01 detected a fixture variable named `window` shadowing
  the browser global. It is renamed to `nativeWindow`; subsequent type checks
  pass. No product behavior was changed for that fixture repair.
- Build-01 desktop attempt 01 passed the complete native/Markdown companion,
  read-only Inspect, exact writes/undo, outside-write refusal and module/app
  restart journey. Its Chinese narrow view was visually inspected.
- Strengthened desktop attempt 02 added actual localized review and keyboard
  focus checks. It reproduced focus falling outside the dialog when the initial
  search control disappeared. Its failure and screenshot remain in the unique
  artifact directory. Build 02 fixes the original shared dialog; the extended
  journey additionally checks Escape and return focus to the invoking control.
- Build-02 regression passes the inner-dialog focus assertion but reproduces
  missing return focus after Escape. React's initial `autoFocus` had already
  focused the search input before `showModal` could record the invoking control.
  Build 03 removes that premature autofocus and retains/restores the actual
  invoking element, including the capture-error dialog. Earlier evidence stays
  unchanged.
- The full build-01 editor suite passes 436 tests. The five new domain cases use
  actual original Host files and source controllers; native domain coverage uses
  a minimal model for atom/range/reading/pane checks. It does not establish native
  DOM editing fidelity. The real desktop journey uses actual pointer and keyboard
  selections in BlockNote and CodeMirror with the public example module.
- The original authoring-guide tests pass 2/2. The complete `module_api` result is
  8,141 characters under the unchanged 8,192-character pruning threshold. These
  and the Inspect journeys use deterministic HTTP fixtures without inference.

## Accepted evidence

The final product build is `editor-selection-access-build-04.log`, exit 0.
Its 348 recorded inputs and the ten separately recorded verification inputs are
unchanged. Build 04 differs from build 03 only in example CSS selectors: companion
styles now target its own controls rather than descendants inside the original
review component. No compiled application source changes after build 03.

- `editor-selection-access-tests-01.log`: 436/436 editor domain tests pass on
  build-01 domain source. Later changes concern shared React dialog focus/cleanup
  and example CSS; domain code remains unchanged.
- `editor-selection-access-desktop-03.log`: eight of nine affected Linux desktop
  cases pass on build 02; the remaining case exposes return-focus loss described
  above. The passing cases cover original library access, independent/shared
  panes, native proposals/Inspect, native/Markdown selection Agent, tabs and
  existing extension behavior.
- `editor-selection-access-desktop-04.log`: both complete affected extension and
  companion cases pass on build 03. They cover original menus/review/export and
  actual native/Markdown selected-text reads, null reads through Inspect, explicit
  acceptance/rejection, complete undo, exact source/BOM/newlines, preserved marks
  and opaque data, stale capture/outside-write refusal, module/app restart, shared
  localization, narrow layout, inner focus, Escape and focus restoration.
- `editor-selection-access-desktop-05.log`: the complete companion journey passes
  on final build 04 after its CSS scope repair. Final dark native/Markdown reviews
  and Chinese/light/narrow companion/result screenshots are visually inspected.
- Original authoring-guide tests pass 2/2 with the complete 8,141-character tool
  result. Final applicable renderer/scenario/domain types and original locale,
  Harness, shell, API and Slot gates pass. The build-03 gate/type source remains
  unchanged by the example-only CSS adjustment.
- All five private desktop launchers have terminal results. An exact process
  audit finds no live owned process. No daily profile or real-model route is used.

Nine affected desktop cases therefore have passing evidence across the recorded
builds, not nine passes against an unqualified single final run. Full source,
test, screenshot, failure and process boundaries are in
`.artifacts/editor-selection-access-validation.json` and
`.artifacts/editor-selection-access-process-audit.json`.

The remaining program includes everyday writing/preferences polish,
cross-workspace libraries, linked bundles, remaining retention, broader input,
accessibility/performance qualification, publication, synchronization and
collaboration. This increment does not establish Notion/Obsidian parity.
