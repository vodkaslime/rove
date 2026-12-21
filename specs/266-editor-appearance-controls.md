# Direct editor appearance controls

Date: 2026-12-14. Status: scoped Linux acceptance complete; the complete
three-layer editor program remains active and incomplete.

Everyday appearance changes should be possible without knowing CSS font stacks
or hexadecimal colors. Keep settings inside the built-in editor and retain the
same externally configurable fields, original Settings revisions and lifecycle.

## Behavior

- Offer system, sans-serif, serif and monospace font choices with a custom family
  field. Preserve arbitrary existing or externally configured families without
  substituting a preset. Do not download fonts or introduce a font service.
- Provide a color swatch/native picker, optional exact color input, and a clear
  per-color return to the application theme. Following the theme remains an empty
  original setting, not a copy of the currently resolved theme color.
- Show an immediate local sample for font, size, leading and colors. Previewing
  never persists settings, changes file contents or adds document undo steps.
  Apply uses the original configuration write; close discards the local draft.
- Put appearance before file-library configuration and keep actions reachable in
  compact settings. State which typography is affected: documents/live Markdown
  or source text/code. Colors continue to affect all surfaces of this editor.
- Opening settings in live Markdown edits the typography actually being shown.
  Source mode uses its source typography. File saving/editing controls remain
  available in both Markdown presentations. Independent preferences modules keep
  their explicit source/document choice.
- An external configuration change does not overwrite a local preference draft.
  Show the existing reload notice; stale Apply remains rejected by the original
  revision guard. Reload adopts the external custom values and updates the sample.
- Source carets follow the configured foreground so a custom light background
  does not hide a dark-theme caret. Follow-theme reset remains responsive to later
  application theme changes.
- Native documents, live Markdown and source use one right-side settings drawer.
  Keep its header outside the scrolling form, preserve the underlying document
  layout and use the available pane width on narrow screens. Keyboard entry and
  Escape dismissal must retain a usable focus destination.
- Resolve the affected reading-position regression rather than accepting only
  the new preferences journey. Layout changes must keep the reading anchor even
  after ordinary scrolling, independently of the editing caret.

## Acceptance

Use the real desktop with temporary profiles. Exercise preset/custom fonts,
preview before Apply, close without applying, exact colors and theme reset,
native/live-Markdown/source scopes, original external module configuration,
revision conflicts, reload, unchanged document bytes/undo, module/app restart,
EN/ZH, dark/light and narrow controls. Inspect actual rendered samples and editor
appearance. Native picker field integration is distinct from OS picker dialog
coverage. Preserve failures and source boundaries; run affected editor journeys,
types and original locale/integration gates. No model inference is required.

This increment does not complete broader writing/input/accessibility/performance,
cross-workspace libraries, linked bundles, remaining retention, publication,
synchronization or collaboration.

## Retained failures and diagnosis

1. The first renderer type check overlapped generated locale declarations from
   the runtime build. Sequential post-build checks pass without suppressing the
   message types.
2. Desktop attempt 01 omitted the required tags/properties from its native
   fixture. The original document parser correctly rejected it; the fixture now
   satisfies `NoteDocument`.
3. Attempt 02 exposed an ambiguous implicit font label containing the select's
   options. Explicit `htmlFor` labels and separate described help fix the actual
   accessible control names.
4. Attempt 03 incorrectly asserted CodeMirror's native caret color. CodeMirror
   intentionally hides that caret and draws `.cm-cursor`; the fixture now checks
   the visible cursor's border, preserving the original library behavior.
5. Build-03 attempt 04 passes eight cases but fails source reading after narrow
   pane maximization. Its native preview screenshot also clips part of the sample
   below the sticky header. The shared settings drawer separates its header from
   the scrollable form and replaces the format-dependent bottom/side layouts.
6. Diagnostic build 04 initially passes the old reading journey in attempt 05.
   An expanded attempt 06 reproduces ordinary-scroll/maximize loss before any
   locale redraw. The retained trace shows wheel scrolling clears the navigation
   target; moving the pane then resets `scrollTop` to zero with no target to
   restore. Completed scrolls now adopt the original CodeMirror snapshot, and
   durable capture refreshes the precise visible-text anchor. Input still
   cancels the previous target. Diagnostic code is removed in build 05.
7. Build-05 attempt 07 passes the expanded reading journey. Appearance reaches
   preview/application, original undo, external configuration and narrow Chinese
   settings, then its new fixture looks for a switcher hidden by the compact
   toolbar. It now opens the original actions menu to use that control.

Logs and screenshots remain under `.artifacts/editor-appearance-*`; the reading
traces and overwritten fixed-path evidence are retained in
`.artifacts/editor-appearance-prior-regressions/`. None of these failed runs is
reported as a passing complete run.

## Scoped acceptance

- All 436 editor domain tests pass in
  `.artifacts/editor-appearance-domain-05.log`. Final build 06 changes only the
  shared drawer's return-focus fallback; domain/controller/scroll source is
  unchanged from the tested build 05.
- All 17 affected desktop cases pass on build 05 in
  `.artifacts/editor-appearance-desktop-08.log`: native writing/reading, library
  folders, appearance, built-in and external settings, responsive panes,
  Markdown media/files/conflicts/history/multiline references, selection review,
  tables, technical writing and source reading.
- All three final build-06 cases pass in
  `.artifacts/editor-appearance-desktop-09.log`: the complete appearance journey
  plus native and source reading. Appearance checks actual native/live/source
  fonts, preview/discard, colors/theme reset, external revision conflicts/reload,
  unchanged file bytes, ordinary undo, keyboard entry/Escape/return focus,
  Chinese narrow controls and module/app restart. The close-focus assertions
  were strengthened during the earlier regression and are qualified by this
  final run, not by its earlier appearance result. Other test inputs are unchanged.
- The final desktop build, renderer/scenario types and original i18n, Harness,
  shell, API and Slot gates pass. Build and verification manifests match all
  350 and 20 recorded inputs respectively.
- Four final appearance screenshots in
  `.artifacts/editor-appearance-desktop-PsNToo/` and the final narrow split/
  maximized source-reading screenshots were inspected. The sample remains
  readable; settings use the same right drawer, with reachable close/actions.
  The two reading screenshots retain the same passage after maximization.
- `.artifacts/editor-appearance-process-audit.json` inspects all nine private
  desktop launchers and exact process groups/XDG directories. No owned process
  remains live. `.artifacts/editor-appearance-validation.json` records exact
  evidence, source boundaries, failures and remaining limits.

This covers native color-input integration, not the separate OS picker dialog.
No real-model inference was used. The broader three-layer requirements remain
open; these functional journeys do not establish general accessibility,
performance, cross-platform input or Notion/Obsidian parity.
