# Markdown selection formatting

Date: 2026-12-14. Status: scoped Linux acceptance complete; the full three-layer editor program remains incomplete.

Continue D01/D02 and daily writing through the original CodeMirror parser,
transactions, source preservation, file writers, preferences and pane owners.
All forty requirements in the three-layer program remain intact and incomplete.

## Behavior

- Selected Markdown prose offers a compact contextual toolbar for bold, italic,
  strike, inline code and H1. Existing menu actions and shortcuts use the same
  formatter. Mod-B/Mod-I remain; Mod-E and Mod-Shift-X add code and strike.
- Alt-F10 reaches the toolbar. Arrow keys, Home and End move among controls;
  Escape/Tab return to the original editor. Pointer actions retain selection and
  focus. Search fields, reading surfaces and literal code blocks do not display
  the writing toolbar. Existing Agent and extension selection actions remain.
- Incremental syntax identifies paragraphs, list/task items, headings and table
  cells. Explicit commands finish the relevant parse within a bounded budget.
  Formatting splits at prose boundaries, protects metadata, fenced/indented code,
  link destinations, images and unrelated syntax, and preserves original text.
- Emphasis toggles actual parsed styles, including authored underscore markers,
  nested bold/italic, mixed selections and partial removal. Interval boundaries
  change formatting delimiters without serializing prose. Shortcut and collapsed
  reference links receive their original explicit reference key before their
  visible label changes. A parser check verifies retained prose and
  intended styles before admission. Inexpressible CommonMark delimiter selections
  receive a localized notice instead of inserting broken syntax.
- Inline code chooses a delimiter longer than authored backtick runs and uses
  CommonMark padding where needed. Existing parsed code can be unwrapped. Heading
  operations retain BOM, container prefixes and multiline content; multiline
  prose uses Setext syntax rather than breaking inline formatting across headings.
- Every action is one original undo step, preserves untouched BOM/mixed line
  endings and uses the actual origin pane. Local autosave, manual drafts,
  external versions and module/application recovery keep their existing owners.
- The maintained CodeMirror search patch commits actual input events, including
  paste and text insertion without keyup, in both search and replacement fields.
  Composition Enter stays with the input method. This does not replace search.

## Acceptance

Verify nested/partial/mixed styles, prose and protected boundaries, links, tables,
literal backticks, multiline headings, BOM/mixed endings, reversed selections,
carets, unsupported boundaries and exact original undo. Exercise the actual Linux
desktop toolbar, pointer/keyboard focus, immediate disk writes, search, source/live/
reading modes, peer panes, retained manual drafts, module/app restart and Chinese
light narrow layout. Preserve existing writing, files, reading and pane journeys.
Type checks, complete EN/ZH resources and original Harness integration gates remain
required. Test profiles must not modify daily model settings or run local models.

## Retained qualification findings

- Domain run 01 has eight passes and one fixture failure: CommonMark backtick
  padding is symmetric; the original expected string omitted the closing space.
  The corrected assertion also verifies actual parsed inline code.
- Build attempts 01/02 fail because new Chinese messages were inserted into the
  import declaration. The dictionary placement is repaired before build 03.
- Initial renderer types expose an unsupported `onfocusout` property and an
  ES2023-only array helper; use the ordinary focusout event and ES2022 operations.
  Initial scenario types also expose incorrect existing pane/module helper usage.
- Desktop run 01 reaches keyboard strike, then expects the opposite nesting of
  equivalent bold/strike markers. The fixture now follows the actual valid source.
- Desktop run 02 reaches module/app restart and Chinese layout, then has no
  selected result. Investigation finds the original search field listens only to
  change/keyup, so non-key text insertion and first Enter can use the old query.
  The maintained patch adds input events. The scenario now requires the selected
  match before dismissal and uses the actual system clipboard for Chinese text.
- Regression run 01 has nine passing journeys and one failed source-writing
  journey. Its previous assertion requires wrapping the entire file, including
  frontmatter and HTML, in one pair of bold markers. The new contract formats
  actual prose separately and uses original undo to recover mixed initial styles.
  Inspecting the failed result also exposes a real Wiki-boundary defect. Existing
  library/media/technical grammars now protect Wiki references, embeds, formulas
  and block identities; the strengthened domain case verifies exact source.
  The original failed run remains recorded rather than counted as a pass.
- A subsequent parser probe reproduces corrupted explicit reference labels and
  lost shortcut/collapsed identities. Reference labels and entities now retain
  their syntax; formatting shortcut text first retains the authored reference
  key. The strengthened domain case checks the original resolver destination,
  and the desktop journey also verifies actual local-file navigation.
- Desktop run 05 passes both original source-file journeys, then the new fixture
  expects a direct-URL data attribute on a reference-style link. Existing reference
  links use the original semantic link-follow command. The strengthened scenario
  now follows each formatted explicit/collapsed link with Mod-Enter, verifies the
  actual second local file, returns to the first and checks exact undo.

The full editor program is not accepted by this increment. Broader writing/input
quality, arbitrary Markdown dialects, external interoperability, performance,
retention, complete synchronization, publication and collaboration remain open.

## Scoped acceptance and final boundaries

- `.artifacts/markdown-format-domain-08.log`: all **46 affected cases pass** on
  the final formatter, source-file and source-pane inputs. This includes explicit,
  collapsed and shortcut reference destinations and the unchanged source owner.
- Build **10**, `.artifacts/markdown-format-desktop-06.log`: the complete
  strengthened new Linux journey passes. It covers pointer/keyboard formatting,
  live/source/reading behavior, actual search/replacement input, references followed
  to a second real file, exact autosave/undo, same-file and different-file panes,
  manual drafts, module/app restart and actual Chinese clipboard/narrow/light UI.
- Build **10**, `.artifacts/markdown-format-desktop-05.log`: both original file
  journeys pass, including outside changes/conflict review and retained drafts.
  The new reference fixture fails in this same run as described above. The run
  remains **two passes and one failure**, not a passing suite. Its corrected and
  strengthened complete journey passes separately in run 06.
- Build **09**, `.artifacts/markdown-format-regression-02.log`: all **eight**
  original native-writing/clipboard/table/search, Markdown reading/writing and
  independent/mixed source-pane journeys pass. The later build-10 change is scoped
  to reference-label/entity protection and retained implicit link identities;
  final build-10 qualification covers that change directly. Eleven distinct actual
  desktop workflows therefore have passing evidence across builds 09–10.
- Final renderer and scenario types pass in `markdown-format-types-05.log` and
  `markdown-format-scenario-07.log`. Original Harness, shell, API, Slots and Slot
  tests pass in `markdown-format-*-01.log`. The locale gate verifies **2,687**
  English/Chinese messages across **276** owned source files; subsequent changes
  do not change those contracts or dictionaries.
- The two final run-06 screenshots, `01-selection-formatting.png` and
  `02-chinese-formatting.png`, were inspected. The toolbar stays compact and
  readable in the actual dark and narrow Chinese/light windows.
- `markdown-format-inputs-10.json` and `markdown-format-compiled-10.json` match
  **245 product inputs** and **830 compiled files**. The final validator records
  **eight terminal private launchers**, no owned live processes and all **40**
  requirements retained in both the program and capability audit. Evidence is in
  `.artifacts/markdown-format-final-validation.json`.

This is scoped writing progress. It does not establish complete Notion/Obsidian
parity, broad OS/input-method or screen-reader acceptance, large-library/media
performance, whole-library migration, complete retention, synchronization,
publication or collaboration. The complete goal remains active.
