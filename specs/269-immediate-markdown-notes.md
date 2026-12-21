# Immediate local Markdown notes

Status: implemented with scoped Linux acceptance. The complete three-layer editor
program remains open.

## User outcome

Create an ordinary Markdown note and start writing without choosing a destination
or pressing Save. The document library offers **New Markdown note** alongside
the original native document action. While editing Markdown, the compact plus
button creates another Markdown note; the explicit **New file** command retains
its existing unnamed text/code draft behavior.

Use the selected library folder, or the configured first library folder. Allocate
a readable `Untitled.md` name (localized at creation), adding a number when the
name is occupied. Create an actual empty UTF-8 file before opening it. Never
replace an existing file, directory or symlink. Writes use the original guarded
filesystem and policy; editing, recovery, history, attachments and undo retain
their existing owners. Honor the existing automatic-saving preference.

Opening the new file must retain previous drafts and undo. Reject creation before
publication when the editor is busy or has no buffer capacity. Concurrent naming
collisions use exclusive publication and choose another name. A late result must
not replace typing or revive a stopped editor. Creation failure preserves the
current document and shows an actionable error; retry uses the same controls.

Native and source action menus also dismiss on outside pointer/focus. The first
complete desktop journey reproduced an open source menu obscuring the settings
close button after the toolbar settings control was used. Keep that interaction
in acceptance instead of avoiding the obstructed control in the fixture.

Creation errors belong to the initiating action. They must not mark the previous
file's save as failed or show native/source save-copy controls for an unrelated
operation. A single dismissible permission explanation remains next to the
retained document, and the original creation control can retry.

## Acceptance

- Native and Markdown entry points, selected/configured folders, duplicate names,
  immediate typing, automatic local writes and no path/save prompt.
- Exact prior-file and draft preservation, undo, attachment insertion, close,
  module restart and application restart using a private desktop profile.
- Existing auto-save opt-out, code-file creation, capacity, delayed creation,
  module lifetime, write refusal, policy and symlink boundaries.
- Inspect EN/dark and ZH/light/narrow screenshots. Run focused Host/Client tests,
  affected desktop journeys, renderer/scenario types and original gates. Preserve
  failed evidence and owned-process accounting.

This increment does not establish overall editor parity or complete publication,
synchronization, collaboration, retention or the remaining writing-quality work.

## Implementation

`MarkdownReuseFiles` reuses its existing guarded file creation for empty notes,
with readable names and exclusive-publication collision handling. The repository
validates selected library folders; the original Host handler passes its module
lifetime check into publication. No new document format or content store exists.

`EditorController.newMarkdown(title, folder?)` shares the existing file opening
and buffer-adoption path. It checks capacity before creation, retains prior
drafts/history, registers pending work with shutdown and refuses late adoption
after typing or withdrawal. The original autosave preference and filesystem
revision own subsequent writes. The public Client service discovery lists this
method. The native/source menus and contextual plus use the same operation.

### Completion lifetime repair

Build-03 desktop acceptance exposed pending CodeMirror completion work surviving
state replacement and module withdrawal. The original autocomplete view plugin
had no destroy hook: its typing and acceptance timers could read a replacement
state without the completion field. Pending provider failures could also dispatch
into a different document, including one with completion enabled.

The tracked `@codemirror/autocomplete@6.20.4` pnpm patch keeps the original editor
and completion implementation. Disposal cancels both timers, aborts running
contexts and retires the plugin. Late provider results/errors and delayed
blur/composition callbacks cannot touch its successor. Active completion and
active provider errors retain their normal behavior. ESM and CommonJS changes
and upstream notices are tracked; no replacement runtime or error filter exists.

## Verification

- `immediate-markdown-domain-01.log`: 32 focused new/existing cases pass.
- `immediate-markdown-domain-02.log`: all 458 editor domain cases pass on the
  recorded build-01 boundary. Later builds change menu dismissal, creation-error
  ownership and the completion dependency; this aggregate is not a final-build
  full-suite claim.
- `immediate-markdown-harness-01.log`: original dynamic Host creation/save and
  both original module-authoring guidance cases pass. The Host test subsequently
  reuses the existing `editorHostFixture` to resolve mixed Client/Host declaration
  faces; its complete rerun passes in `immediate-markdown-harness-02.log`.
- Build 02: `immediate-markdown-build-02.log`. Renderer types pass in
  `immediate-markdown-types-04.log`; original i18n/Harness/shell/API/Slot gates and
  all three Slot scanner tests pass in `immediate-markdown-gates-02.log`.
- `immediate-markdown-desktop-04.log` passes seven affected Linux desktop cases:
  native writing/media/restart, library folder configuration, editor appearance,
  responsive panes, both original Markdown file journeys and Markdown reuse.
  Both remaining journeys pass on unchanged build 02 in
  `immediate-markdown-desktop-05.log`, giving nine unique passing affected cases.
- Visual inspection of the successful build-02 permission screenshot finds
  duplicate creation-error presentation and unrelated save-retry controls.
  Build 03 separates action errors from existing document-save errors. All 32
  affected new/controller/file/reuse domain cases pass in
  `immediate-markdown-domain-03.log`. Its complete new-note and actual native/
  Markdown saving-failure run is retained as `immediate-markdown-desktop-06.log`:
  five cases pass, but new-note acceptance catches the completion exception.
- `immediate-markdown-desktop-07.log`: all three repeated new-note journeys
  reproduce that exception. Full page-error stacks remain in the fixture/log.
- `immediate-markdown-completion-01.log`: three deterministic browser cases
  reproduce typing-timer, acceptance-timer and late-query-failure defects before
  the patch. Final `immediate-markdown-completion-04.log` passes all 13 cases:
  four retirement modes at three pending stages, plus working active suggestions
  and visible active-provider errors. No page error is suppressed.
- Final product build 04 passes. Its 208-input manifest includes all prior scoped
  editor/config/locale inputs, package metadata, workspace/lock and tracked
  dependency patches. None of the original 198 build-03 inputs changed; the
  additional product fix is the tracked completion dependency patch.
- `immediate-markdown-domain-04.log`: all 38 affected creation/controller/file/
  reuse/link domain cases pass. Final renderer/scenario types and all original
  i18n/Harness/shell/API/Slot gates pass in types-06, scenario-types-07 and gates-04.
- `immediate-markdown-desktop-08.log`: all three repetitions of the complete
  new-note Linux journey pass on build 04, including immediate local saving,
  exact media bytes, creation refusal/retry, retained manual preference and drafts,
  module/application restart and actual 540-by-780 Chinese/light presentation.
  `immediate-markdown-desktop-09.log` passes all four affected existing desktop
  cases: builtin settings/external configuration, both ordinary-file persistence/
  conflict journeys, and native/Markdown completion/previews/backlinks. Actual
  completion, complete undo and restart remain functional on final build 04.
- Final build-04 screenshots were inspected in
  `.artifacts/markdown-create-desktop-UIQs5n/`: dark local writing/media,
  creation-permission failure and Chinese/light/narrow writing. The failure view
  shows one dismissible action error without unrelated save controls. All three
  repeated journeys have separate screenshots and exact-byte evidence; the other
  two evidence directories are `markdown-create-desktop-We2n8Z` and
  `markdown-create-desktop-zwi4rh`.
- Product and verification manifests are scoped records, not whole-repository
  hashes: `immediate-markdown-build-04-inputs.json` and
  `immediate-markdown-verification-inputs-02.json`. The final product is unchanged
  from build-04 inputs. `immediate-markdown-process-audit.json` records all nine
  private desktop launchers as terminal and zero live owned descendants.
  Tests use temporary profiles/workspaces and no model inference; daily user
  settings and running user instances are not part of the acceptance claim.

## Preserved failures

The first desktop attempt read a newly requested file before asynchronous
creation/focus completed; the fixture now waits for the actual editing surface.
The second reproduces the real undismissed menu covering the settings close
button. Build 02 fixes that owner behavior, and the journey asserts dismissal.
The third fixture expected an unnamed dirty tab's accessible name to exclude its
pending-changes state; it now identifies the actual tab by its file title.
The fourth run retains a builtin regression still executing its former direct
New-file locator and a new-note quit assertion assuming a leading newline from
Chromium's synthetic multiline insertText. The updated fixture uses the visible
New-file menu and actual Enter typing, retaining exact-byte quit verification.

Types 01–02 precede rebuilt shared dictionary declarations. Scenario-types 03
also records the existing Host runner's mixed Client/Host face mismatch; the
original Host fixture now supplies its checked native runner. None of these
failed aggregates is represented as a pass.

Completion browser run 03 passes all 12 lifetime cases but its added positive
fixture offers a label that cannot match the typed prefix under default filtering.
The fixture now uses unfiltered results, as the actual Markdown-link provider does;
the complete positive and lifetime suite passes in run 04 without product changes.
