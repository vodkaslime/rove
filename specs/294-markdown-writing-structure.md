# Markdown writing structure

Date: 2026-12-14. Status: scoped Linux acceptance complete; the full editor program remains incomplete.

Continue daily writing requirements D01–D06/D18 and technical-content requirement
K08. Live Markdown and reading should present ordinary lists and fenced code as
document content, with restrained spacing and direct editing. Preserve the
original CodeMirror buffer, parser, history, file writer and resource owners.

## Intended behavior

- Unselected unordered list markers become readable bullets. Ordered lists respect
  their authored start and show sequential numbering while retaining source bytes. Checkbox lists retain the existing original-buffer
  toggle, and quoted/nested lists keep their context. Selecting syntax in Live
  Markdown exposes the original marker; source mode stays unchanged.
- Ordinary fenced code has a compact language label, exact code copying and an
  editable body. Reading hides fence delimiters. Live Markdown can reveal the
  exact fence source for changing its language or delimiters. Unknown languages
  remain readable code. Existing formula/diagram presentation retains ownership.
- The installed language parsers supply code highlighting where available; do
  not add a separate editor, parser serialization path or code execution service.
- Prose blank lines use restrained visual spacing. Blank lines inside code,
  metadata, tables, HTML and selected source retain their original meaning and
  editing geometry. Presentation must not delete or normalize file bytes.
- Buttons follow the existing locale, theme, keyboard and module lifecycle.
  Copy failures remain visible and do not modify content. Read-only mode must
  never expose a mutating command.

## Acceptance

Exercise actual writing, keyboard navigation, selection, search, clipboard,
autosave/manual drafts, undo/redo and restart in isolated desktop profiles.
Include nested and quoted fences, blank code lines, empty/unclosed fences,
unknown languages, literal Markdown inside code, checkbox lists, multilingual
text and exact BOM/mixed-line-ending preservation. Inspect dark/light and narrow
EN/ZH layouts, and retain related media, reference, table and source regressions.

This work does not establish complete writing quality or Notion/Obsidian parity.
All forty requirements in specs 199/200 and the three-layer goal remain active.

## Implementation and retained owners

The original Markdown tree supplies list structure and fenced `CodeText` nodes.
Known installed language parsers supply code highlighting. Direct CodeMirror
decorations provide language/copy/source controls, preserve code blank lines and
hide closing fences without swallowing following headings. Live selections
expose authored list numbering; reading displays the sequence from the authored
start, including ordered checkboxes. Blank prose lines retain enough height for
legible gutters, whose font size follows document typography.

Math and Mermaid remain owned by the original technical preview, including its
pending and failed states. The new code presentation never masks that owner's
source fallback. Original file writers, exact raw text, histories, undo, resources
and locale lifecycle remain authoritative.

`source-clipboard.ts` supplies exact original selection slices through
CodeMirror's clipboard-output facet. It preserves BOM/mixed endings for explicit
source selections without replacing clipboard events, cut transactions,
line-wise copy or unrelated payloads. Copying a code block uses parser-owned
literal content with the original list/quote prefixes removed.

## Verification and boundaries

- `markdown-structure-domain-07.log`: all 62 affected final-input cases pass,
  including code extraction/highlighting, technical-owner fallback, mixed source
  clipboard ranges, original editing/undo, media and source panes/positions.
- Build 03 passes the strengthened writing and technical journeys in
  `markdown-structure-desktop-03.log` and all seven final related regressions in
  `markdown-structure-regression-02.log`. These nine final-build journeys cover
  real clipboard copying/failure feedback/cut, exact local bytes and undo,
  language/body edits, ordered checkboxes, source/reading transitions, manual
  drafts, restart, formula/diagram failure and worker disposal, references,
  tables, mixed drops, independent panes and same-file selection movement.
- Final renderer/scenario types pass in `types-03.log` and `scenario-04.log`.
  Original Harness/shell/API/Slot gates and 2,682-message locale checks pass
  before the last presentation-only refinements; shared contracts, runtime and
  locale sources remain unchanged after those gates.
- The three final writing screenshots were inspected in desktop run 03. Actual
  Chinese/light 520-pixel geometry checks 34 gutter labels with no overlapping
  text. This is scoped layout evidence, not complete accessibility acceptance.
- `markdown-structure-final-validation.json` records matching 240 product inputs
  and 830 compiled files, five terminal private launchers, no owned live
  processes (including deliberately stopped domain runs) and all forty retained
  requirements. No daily desktop profile or model configuration was changed.

## Retained failures and partial runs

Desktop run 01 reproduced mixed line endings normalized by ordinary whole-file
copy. The original-buffer output filter fixes this, and build 03 verifies both
copy and cut plus exact undo. Build-02 regression run 01 passes thirteen cases
and fails two: ordinary code presentation masks technical parser failure source,
and a blank line inside code receives prose spacing. The original tests and
`domain-06.log` reproduce these failures; final code preserves technical ownership
and excludes code-line geometry before styling prose blanks. Final writing also
checks ordered checkbox numbering and the visually reproduced gutter overlap.
Technical failure screenshots/logs remain in `markdown-structure-technical-failure-01`.

The broad `domain-02` run was stopped for excessive default concurrency. The
bounded `domain-03` run was stopped before installing the reproduced clipboard
fix after reporting 447 passing cases. Neither is a completed full-suite result;
their stop records are retained. Earlier passing desktop run 02 predates the
strengthened cut, source-numbering, code-blank and gutter checks. It does not
substitute for the final build-03 results above.

Wider native/Markdown writing and input quality, accessibility, platform coverage,
interoperability, performance, retention, complete synchronization, publication
and collaboration remain open. All three layers stay active and incomplete.
