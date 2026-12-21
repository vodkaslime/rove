# Markdown block insertion

Status: scoped build-03 Linux qualification complete. Full three-layer acceptance
remains incomplete.

Advance D03/D04 through the existing CodeMirror source editor and private
Markdown suggestion editor. All forty requirements in specs 199/200 remain;
the three-layer program is incomplete.

## Behavior and ownership

Typing `/` on an otherwise empty top-level line opens a searchable block menu.
Headings 1–6, bulleted and numbered lists, checklists, quotes, dividers, fenced
code, GFM tables, math and Mermaid use the existing parser and live presentation.
English keywords and the current EN/ZH labels are searchable. Keyboard selection,
Enter, pointer acceptance and Escape use the maintained completion owner. Empty
editable documents explain the slash gesture with a compact placeholder.

The primary editor adds a source to its original `[[` autocomplete configuration;
it does not install a competing override. Private suggestions use the same source
and their own original draft transactions. Inserts are one isolated history step,
retaining source bytes outside the changed line and existing autosave, same-file
pane, read-only and live collaboration owners. No native-only block is disguised
as portable Markdown. Media, linked notes, web cards and reusable fragments retain
their existing captured commands; this menu does not yet unify those pickers.

Only a standalone top-level slash line is interpreted as a request. Paths, URLs,
inline prose, HTML/code, YAML frontmatter, nested lists/quotes/tables, nonempty
selections, multiple carets, read-only views and composition are excluded. An
incomplete syntax tree defers the menu. Acceptance rechecks the current request
and query. A changed context is never replaced using stale menu offsets. Ordinary
source and live modes share the menu; reading does not allow insertion.

Blocks are separated from adjacent paragraphs without rewriting them. Dividers
use `***` so a first-line insertion cannot become unfinished YAML frontmatter.
The BOM and unrelated mixed line endings remain owned by original `sourceText`.
Closed table/code/math/Mermaid/divider blocks retain an editable paragraph after
their source. Existing separators count toward that boundary; insertion does not
duplicate them. The caret starts inside the new content, or after the divider.

Dollar math is excluded even though CodeMirror's Markdown tree does not classify
it. Top-level fence checks exclude original code/HTML/nested contexts, and the
existing technical parser checks inline math in the containing paragraph. A
dollar-bearing paragraph over 32 KiB defers completion rather than performing an
unbounded synchronous parse. This is a conservative insertion boundary, not a
new math renderer or storage format.

The private suggestion wrapper routes case-independent Ctrl/Cmd-Z, shifted Z and
Y to its original CodeMirror history, matching primary source panes. Its visual
table cells keep their original focus-restoring history route. Composition,
read-only and non-source controls retain their guards. No second undo stack is
introduced.

## Scoped validation

Build 03 retains 552 captured inputs, 551 unchanged inputs and 916 matching
compiled outputs. The only later input change is the strengthened desktop test;
no production source changed after the build. All 98 affected logic/Host cases in
six files pass in `block-insertion-logic-07.log`, including 49 block-menu cases.
Renderer/Electron/scenario types, 3,100 EN/ZH messages and original Harness,
API, Slot, shell and seven installed-editor-patch gates pass. The final scenario
types pass again in `block-insertion-scenario-types-07.log`.

Seven distinct final-build Linux desktop workflows pass across runs 09/11/12/13:

- The strengthened insertion workflow covers keyboard selection/Enter, pointer
  acceptance, Escape, ordinary code/path/math input, complete saved GFM and
  technical structure, exact original BOM/mixed-ending bytes, autosave/restart,
  reading mode, private suggestion source/live restoration, isolated undo/redo,
  original Wiki completion, manual-save draft recovery and same-file pane edits.
- Existing writing, independently retained comment panes, linked documents,
  private rich suggestions/attachments and both ordinary-file/conflict-recovery
  workflows retain their original assertions.
- The Chinese/light menu is hit-testable inside a 720-pixel window, survives
  local autosave and remains visible after the final screenshot. Three inspected
  run-11 screenshots show separated table/code/math content, the private source
  suggestion and the localized menu. The outer shell's diagnostic wraps at this
  width; whole-shell narrow layout is not accepted here.

The immutable result is `.artifacts/block-insertion-validation.json`. It records
source/test/output hashes, exact run scopes, screenshots, retained failures and
unchanged prior checkpoint records. No private desktop processes remain. No model
inference, daily-profile mutation or replacement runtime was used.

## Retained debugging boundaries

- Runs 01/02 reproduced a private-history shortcut error: the synthesized
  lowercase `z` with Shift resolved to undo through the original keymap. The
  case-independent wrapper now uses the existing undo/redo commands. The final
  journey exercises both lowercase and uppercase shifted key events; this is
  distinct from actual OS input-method qualification.
- Run 03 restored the private table correctly in live mode, while the fixture
  incorrectly expected literal table source before switching modes. The fixture
  now checks the restored visual table, then switches to source explicitly.
- Run 04's seven original assertions passed on build 02, but screenshot/source
  review found code joining a preceding EOF table. Substring assertions were
  insufficient. Build 03 follows the original table command's editable trailing
  paragraph convention. The strengthened journey checks the complete saved GFM
  table/code structures and independent math/Mermaid content, preserves the
  original BOM/mixed-ending prefix, and uses ordinary Enter keys for new lines.
- Run 04's outer tool process exited with 143; its original inner private-desktop
  runner completed with 0. Its recovered result preserves both statuses and
  verifies unchanged test inputs and restored historical artifact directories.
  It is not the final-build qualification.
- Runs 05/06 exposed fixture parser assumptions: tables require the original GFM
  parser, and disposable semantic comparisons normalize CRLF before comparing
  node values. Original file-byte assertions remain separate and exact.
- Run 07 correctly refused a slash request still inside a continued quote. The
  final fixture explicitly exits the generated quote/list prefix before requesting
  a top-level block. Nested slash insertion is outside this increment.
- Earlier captures with default screenshot caret hiding omitted the transient
  popup even though DOM hit testing found the option. The final capture keeps the
  caret, waits for actual autosave, checks option hit testing, and checks that the
  option remains visible after the screenshot. It does not claim a product
  tooltip-positioning fix or a complete outer-shell narrow-layout qualification.

## Remaining work

Unify Markdown media, link, web-card and reusable-content pickers only through
their original captured targets and private-draft owners. Nested/container
insertion, conversion between existing block types, complete discoverability,
actual OS composition, screen-reader use, sustained large-document performance,
cross-platform input and independent live-collaboration insertion still need
their own qualification. Native-only modules remain native blocks. These limits
do not remove any of the original forty requirements.
