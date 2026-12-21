# Source-preserving visual Markdown tables

Date: 2026-12-11. Status: scoped Linux source workflow and affected desktop
regressions verified. The full three-layer program remains incomplete.

This increment addresses the ordinary Markdown part of D07 in the full
[document program](199-document-editor-program.md). The three-layer objective
remains incomplete.

## Behavior and implementation

The maintained GFM parser identifies tables in the original CodeMirror buffer.
Live mode supplies directly editable cells, row/column insertion, deletion and
movement, alignment, keyboard navigation and rectangular clipboard paste.
Inactive cells display inline formatting; focused cells edit their inline
Markdown. Source mode remains available. An explicit table action switches
between visual and source editing without converting the document format.

Each operation edits only the necessary source spans. Existing original Host
writes, raw line-ending preservation, save preference, conflicts, undo and module
lifetime remain authoritative. No alternate persistence or document serializer
is added. Headers remain required; row removal cannot delete a header and column
removal cannot delete the final column. Missing/overflow cells remain represented.
Quoted and list-contained tables retain their source prefixes.

Clipboard matrices may grow the table and are one undoable edit. Plain TSV and
simple HTML tables are supported. A paste is bounded to 100 rows/100 columns.
Tables above 5,000 cells remain available as source. These limits do not establish
general performance or arbitrary spreadsheet interchange qualification.

## Required evidence

- Actual desktop cell/row/column/alignment and keyboard interactions.
- Rich display and exact BOM/mixed-EOL saves with complete undo/redo.
- Clipboard matrix growth, outside text preservation and source-mode round trips.
- Outside writes, manual-save preferences, disable/re-enable and app restart.
- Chinese/light/narrow presentation and input composition boundary.
- Existing Markdown media, references, technical content, links, selection Agent,
  conflicts and native writing regressions, plus types and original integrity gates.

Column-width editing, merged cells, cross-application clipboard corpora, OS IME,
accessibility and large-table qualification require further work.
Inline cell links display their label; following links, editing embedded media
and selection Agent actions remain available through source. Dedicated visual
cell selection/Agent integration and richer cell content remain further work.

## Investigation record

- The initial domain run passed 228/229 tests. Single-column conversion added
  an unnecessary space before its required pipe; the source writer now retains
  the existing padding. The next run passed all 229 tests.
- Desktop run 01 expected new-cell padding on the wrong side. The assertion was
  corrected to the actual source-preservation rule; row/column and undo checks
  were retained.
- Runs 02/03 exposed a real CRLF integration failure: new rows were correct on
  disk, but the editor's CRLF-configured text constructor treated an LF-only
  insertion as one line. Operations now insert CodeMirror `Text` with explicit
  line boundaries. The original raw-source field still owns disk line endings.
  The keyboard event record remains at
  `.artifacts/markdown-tables-desktop/events.json`; per-run failure contexts are
  retained in `.artifacts/markdown-tables-results-02/` and `-03/`. The shared
  `failure-source.md` is overwritten by later failures and is not an archive of
  the original failing run.
- Run 04 passed edits, row/column operations, native clipboard, source switching,
  outside updates, composition events, manual saves and nested tables, but failed
  language/theme switching because presentation recreation forgot the selected
  visual surface. A stable, buffer-owned field now retains that choice. Run 05
  passed the complete build-04 journey, including app restart.
- Source review added overflow-header/alignment protection so editing an extra
  ragged-row column cannot make the header and delimiter disagree. All 230 domain
  tests passed before the final input-presentation adjustments.
- Visual inspection found the source caret drawn at the full widget height.
  The visual-table state now suppresses that source caret; textarea carets remain
  native. Multi-column tables scroll inside their own area and focused textareas
  measure their content height.
- Run 06 added search/replace and detached-callback checks. Its language assertion
  incorrectly assumed the preceding search had left the table in visual mode.
  The driver now explicitly chooses visual editing before testing its retention.
  Run 07 passed the expanded build-06 journey, including detached-callback refusal.
- Per-keystroke whitespace handling now retains the focused cell's original
  padding and typed value, rather than trimming just-typed spaces. The final
  journey adds actual successive character input to verify this boundary.

Intermediate type checks also caught stale generated locale declarations and an
attribute-map return type; the final renderer/scenario checks must pass. These
records do not qualify the entire editor or any complete program layer.

## Verification

Final runtime product source is desktop build 08. The journey uses temporary
profiles/workspaces and restores the real system clipboard. Daily settings,
managed runtimes and frozen releases are unchanged. No model is invoked.

| Evidence | Result |
| --- | --- |
| `.artifacts/markdown-tables-build-08.log` | Final source desktop build passes; existing bundle-size and upstream directive warnings remain. |
| `.artifacts/markdown-tables-domain-05.log` | All 230 editor tests pass, including eight table source/operation tests. |
| `.artifacts/markdown-tables-desktop-08.log` | The complete build-08 Linux table journey passes: rich cells, successive character input, escaped pipes, row/column operations, alignment, Tab insertion, native TSV/HTML clipboard, exact local file saves/undo, source modes, outside changes, composition events, manual-save preference, find/replace, nested tables, new table insertion, language/theme changes, detached-callback refusal, module restart and app restart. |
| `.artifacts/markdown-tables-regressions-01.log` | All 15 affected serial build-08 Linux desktop journeys pass: both link-interaction scenarios, four native writing/clipboard/table/search scenarios, built-in editor/configuration, Markdown media, two file/autosave/conflict scenarios, mixed links, document references, attachment repair, selection Agent and technical content. |
| `.artifacts/markdown-tables-types-06.log`, `markdown-tables-scenario-types-07.log` | Final renderer and scenario/domain TypeScript pass. |
| `.artifacts/markdown-tables-locale-01.log` | All 2,007 EN/ZH messages, placeholders and 212 owned sources pass. No later copy changes follow this gate. |
| `.artifacts/markdown-tables-harness-01.log`, `-shell-01.log`, `-api-01.log`, `-slots-01.log`, `-slot-tests-01.log` | Original 5,099 Harness files, eight shell files, API, 73 Slot contracts and three Slot scanner tests pass. |

The final dark/wide and Chinese/light 720px app-window screenshots were inspected
at `.artifacts/markdown-tables-desktop/01-table-dark.png` and
`02-table-chinese-light.png`. Their controls remain within the document pane,
the table keeps its own overflow, and the spurious full-height source caret is
absent. This is scoped visual evidence, not general accessibility qualification.
Chromium composition events do not qualify an operating-system IME candidate
window. Clipboard fixtures do not establish real Word/Notion/Obsidian parity.
No product changes follow the final table journey and affected regressions.
