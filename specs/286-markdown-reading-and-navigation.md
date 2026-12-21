# Markdown reading and navigation

Status: scoped Linux implementation and affected desktop qualification accepted.
The complete three-layer editor program remains active and incomplete.

## User outcome

Ordinary Markdown has reading mode, a heading outline and document statistics
inside the built-in editor. Reading uses the original CodeMirror document and
existing media/reference presentation, with selectable text, search and copy.
Returning to editing restores the previous source/live presentation. Each open
file retains its own reading preference through module/application restart.

The outline follows existing heading identities, including duplicate headings,
Setext headings and nested headings. Navigation uses original source coordinates
and never serializes Markdown. Statistics use the maintained Markdown/GFM/math
parser and shared Unicode counting. Count headings, prose, code, table cells and
image descriptions; exclude syntax, link destinations, metadata, HTML and formula
source. The drawer states these boundaries and the reading-time estimate.

## Ownership and behavior

- Original Client Store retains the per-file reading flag and reading position.
  Toggling never changes document bytes, content revision or undo history.
- Original CodeMirror read-only and editable facets govern input. A transaction
  filter also rejects widget/raw-source mutations. Public editing APIs, Agent
  acceptance, transforms, reusable insertion and attachment admission enforce the
  same state. Export and ordinary copy remain available.
- Reading is a presentation choice, not a filesystem permission. Previously
  admitted attachment completion, pending saves and externally observed content
  retain their existing owners. Manual drafts never acquire implicit saves from
  toggling, viewing the outline or statistics.
- Existing formula, table and media previews remain visible while selecting or
  navigating in reading mode. Editing controls are hidden or disabled. Reading
  hides YAML frontmatter, line numbers, folding controls, the active-line highlight
  and source-only footer details. Properties remain readable in the module's
  disabled property controls. Source/live transitions restore editing preferences
  and retain the original viewport owner. Explicit reload retains the read mode.
- The compact action menu contains outline, statistics and reading/editing.
  The existing Markdown view selector includes reading mode. Drawers reuse the
  settings geometry, keyboard dismissal, focus return and shared locales.

## Acceptance

Use domain tests for heading identities/raw offsets, GFM/Unicode statistics,
unchanged revisions and undo, per-file recovery, manual drafts, autosave, outside
updates, admitted attachments and refused mutations. Test real private desktop
copy/search, keyboard refusal, outline navigation, media, statistics, actual
file bytes, original undo, module/application restart, external changes and
Chinese/light/narrow operation. Inspect screenshots and preserve failed evidence.

Run affected source/media/table/reading/clipboard/extension/transfer regressions,
renderer/Host/scenario types and original locale/Harness/shell/API/Slot gates.
Do not rebuild while a desktop consumer is running. Record exact verification
boundaries; passing scoped journeys do not establish overall editor parity.

Mixed Markdown/native split panes, cross-window/inline transfers, wider writing
quality, interoperability, performance, retention, complete synchronization,
publication and collaboration remain part of the original program.

## Retained qualification findings

1. Build 01 caught a duplicated existing locale key. The added copy was removed;
   original translations remain authoritative. Build 02 and later complete.
2. Desktop run 01 reproduced a visible table toolbar in reading mode: its authored
   flex layout overrode the browser's hidden-attribute rule. A scoped hidden rule
   now takes precedence. Agent/extension undo also rechecks read mode before
   claiming an accepted proposal was undone.
3. Runs 02–03 exposed fixture assumptions about CodeMirror search. Its input is
   a textbox, and the original query commits on keyup/change. The journey now
   types normally and checks the actual selected match. Neither search behavior
   nor its original owner was replaced to satisfy the fixture.
4. Run 04 and its inspected screenshot showed outline navigation leaving a target
   heading at the bottom edge, with its section below the viewport. Outline
   navigation now requests start alignment through the original source navigation.
   The screenshot also exposed code-editor gutters and active-line highlighting
   in reading mode; reading now removes these while retaining saved preferences.
5. Scenario types caught a string attachment receipt in the test fixture and
   missing ambient declarations in its scoped config. The fixture now uses the
   original attachment-ref shape and the config includes existing declarations.
6. Run 05 passes twelve of thirteen affected desktop journeys, including the new
   complete reading journey. The rich-clipboard fixture's DOM-only fill leaves a
   trailing empty CodeMirror line. Its replacement step now uses actual editor
   Select All and text input, retaining the exact-byte assertion for revalidation.
7. A separate statistics probe catches Wiki media omitted from attachment counts,
   embedded documents counted as images and escaped Wiki-looking text stripped.
   Statistics now follow original resource/reference spans and retain literal
   escaping. A new entity/alias test additionally catches trimming a space at a
   span boundary; sentinel decoding now preserves both ends.
8. Screenshot review shows the first heading clipped after outline navigation:
   its hidden Markdown marker has zero-height coordinates. The existing anchor
   parser now supplies the first actual heading-content offset for scrolling,
   while selection and file identities retain their original offsets. Read-only
   table-cell focus and the shared selection-action menu also retain reading mode.
9. Runs 07–08 reproduce an empty clipboard after selecting the whole reading
   document, opening the actions menu and returning to the editor. Captured real
   focus/key/copy events show the model selection retained while the browser
   selection remains outside the editor. The existing CodeMirror focus owner now
   restores the selection synchronously on read-only focus. Run 09 copies the
   complete source; run 10 asserts exact BOM/CRLF clipboard bytes after that menu
   round trip. No replacement clipboard implementation or delayed test input is
   introduced.
10. Run 09 then reproduces loss of the first heading's line decoration directly
    after hidden YAML. The metadata replacement's inclusive end consumed that
    decoration at the shared source boundary. Making its end non-inclusive keeps
    the original line rendering. Run 10 verifies the first heading is on screen
    and larger than body text (28.8 px versus 16 px), while exact file bytes and
    undo remain unchanged. Its three dark/wide and Chinese/light/narrow screenshots
    were visually inspected.
11. The final affected run 11 exposes a rich-clipboard fixture sending caret
    movement while the previous file's textbox is still mounted. The library
    helper now waits for the requested row's selected identity before editing;
    it no longer treats an already-visible textbox as proof of file navigation.
    Exact paste-position and undo assertions remain unchanged. Run 12 passes
    both complete targeted repetitions on the unchanged final product build.

## Current verification boundary

Build 08 contains the two reproduced presentation/focus fixes. Product inputs
and compiled outputs are recorded in `.artifacts/markdown-reading-inputs-08.json`
and `.artifacts/markdown-reading-compiled-08.json`. The 32 final affected domain
cases, renderer types and scoped scenario types pass in `markdown-reading-*-10.log`.
Earlier full-domain (548 cases), Host and original-integrity gate results retain
their earlier source boundaries; they are not presented as a new full-suite run.
The complete new desktop journey passes in runs 10 and 11. Run 11 passes twelve
of thirteen affected workflows and retains the clipboard failure above; run 12
passes that complete corrected workflow twice. Thus all thirteen affected
workflows have passing final-build evidence, not one uninterrupted green run.
Final scenario types, including both changed desktop fixtures, pass in
`markdown-reading-scenario-11.log`. The three run-11 reading screenshots were
visually inspected, including dark/wide statistics and media and Chinese/light
520-pixel outline presentation.

`.artifacts/markdown-reading-final-validation.json` verifies 230 scoped product
inputs and 822 compiled artifacts unchanged through final acceptance. All twelve
private launchers have terminal result records and no live owned process-group
members. No daily profile, frozen release input or model configuration changed.
The full three-layer program, including mixed panes, richer transfers, writing
quality, performance, retention, complete sync, publication and collaboration,
remains active and incomplete.

All prior runs, source screenshots and errors remain under
`.artifacts/markdown-reading-*`. No failed run establishes complete acceptance.
