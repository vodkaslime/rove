# Multiline document search

Date: 2026-12-14. Status: scoped Linux acceptance complete; the full editor program remains incomplete.

Continue D06/D16 and daily writing without replacing BlockNote, the maintained
ProseMirror search plugin, document transactions, file writers or history.

## Behavior

- Search and replacement fields accept pasted multiline text and Alt+Enter.
  Enter/Shift+Enter retain next/previous navigation. A native text selection seeds
  search with its paragraph and soft-line-break boundaries intact.
- Adjacent editable text blocks form a searchable run with newline boundaries.
  Nontext blocks, table cells and separate layout containers bound these runs.
  A search must not skip an image or module block and then delete it on replace.
- Literal and regular-expression matches map to actual native positions. The
  maintained query engine handles matching, captures and replacement operations;
  original transactions apply edits, preserve unaffected data and own undo.
- Replacement newlines insert ordinary soft line breaks within prose, like
  Shift+Enter in the editor; code retains literal newlines. They do not invent
  new document IDs or serialize the document through a plain-text format.
- Search highlights and keyboard navigation remain available in reading mode;
  replacements remain unavailable. Locale, theme and narrow layout use existing
  product conventions.

## Acceptance

Verify plain/regex matches across paragraphs, partial boundaries, marks/links,
captures, empty blocks, soft breaks, Unicode, reverse navigation, zero-width
matches, protected media/module/cell/layout boundaries, and one-step undo/redo.
Use actual desktop typing/paste/keyboard, local autosave, restart, folded content,
read-only mode and narrow Chinese/light controls. Retain existing native search,
reading, mixed-pane and clipboard regressions. Source Markdown search is unchanged.

Titles and metadata remain separate from body search. This increment does not
complete D16 or the full program. All forty requirements in specs 199/200 remain.

## Implementation

`document-search-text.ts` caches a search-only text projection by immutable
ProseMirror document identity. Each boundary maps back to an original position;
text runs stop at nontext content, table cells and layout containers. This is
not a saved document, a second editor or a replacement history owner.

`DocumentSearchQuery` delegates matching and replacement planning to maintained
`prosemirror-search`. Capture indices map back to original rich slices. Its
existing dependency patch now enables multiline regex anchors; the previous
literal-dollar correction stays intact. It also advances reverse Unicode search
by complete code points and retains adjacent zero-width matches during replace
all; replace-next advances beyond its current zero-width result. Literal search uses an escaped pattern
in the same matcher, retaining Unicode positions without repeatedly lowercasing
the entire joined text. Unchanged separators between captures retain their
actual block boundaries, identities, attributes and metadata.

Copied captures receive fresh structural IDs. The existing document archive
retains each copied block's opaque properties; original transactions and the same
file writer own the result and its undo/redo. This avoids duplicate-ID save
failures without introducing a second copying or persistence subsystem.

The existing search panel accepts multiline text, preserves selected paragraph
boundaries and explicitly inserts Alt+Enter line breaks. Enter/Shift+Enter retain
forward/backward navigation. Original highlights, replacement commands, undo
isolation, local saving, retained views, reading mode and lifecycle remain owners.
The original editor DOM is keyboard-focusable in reading mode. Dismissing search
focuses that DOM and lets the existing native focus handler restore selection;
ProseMirror deliberately skips DOM focus in its own read-only focus method.

## Retained failures

The domain checks reproduced and repaired separator replacement that collapsed
retained capture blocks, and Unicode case-expansion offsets. Initial desktop
acceptance reproduced missing Alt+Enter insertion on Linux. Its selection fixture
also clicked a live link and opened a private test browser; that verified private
browser was stopped so teardown could finish. These failures remain recorded in
`multiline-search-domain-02.log`, `domain-04.log`, `desktop-01.log` and
`multiline-search-test-browser-stop.json`.

Desktop run 02 reproduced duplicate IDs in copied multiline captures and refused
autosave. Run 03 exposed a fixture expectation that did not account for the
original replacement engine's insertion marks on new punctuation; the fixture
now distinguishes retained capture marks from those new literals. Run 04 found
the nonfocusable reading surface. Runs 05/06 reproduced missing read-only focus
return after search dismissal. Their failure profiles, screenshots and logs stay
available; none is described as a passing complete journey.

The targeted zero-width Unicode case was bounded and terminated after four
seconds before its fix (`multiline-search-unicode-stall-01.json`, exit 124).
Domain run 11 then reproduced missing adjacent matches. The final domain check
and actual desktop journey cover correct counting, replacement, undo and forward
progress around emoji. That bounded failing run is not a completed suite.

Build 09 passes the complete new Linux journey in
`multiline-search-desktop-07.log`. Both dark/English and 520-pixel light/Chinese
screenshots were inspected. The failures above retain their original boundaries.

## Verification and remaining scope

- `multiline-search-domain-13.log`: all 40 affected cases pass, covering search,
  original transactions, history, buffers, selections, Agent proposal boundaries
  and block archives. The later changes only restore read-only search focus.
- Build 09 passes the new complete journey in `multiline-search-desktop-07.log`
  and all seven existing desktop journeys in `multiline-search-regression-01.log`.
  These eight workflows cover native writing, original find/replace, clipboard
  and images, visual tables, reading, independent panes and mixed source/native
  panes, with actual local files, undo, drafts, conflicts and restart.
- The new journey includes actual selected multiline text and OS clipboard paste,
  Alt+Enter input, folded-result navigation, soft breaks and code newlines,
  protected module/cell/column boundaries, copied capture IDs and opaque metadata,
  exact undo/redo, Unicode zero-width replacement, read-only keyboard focus and
  search dismissal, and narrow Chinese/light controls. Large multiline controls
  also retain visible match geometry. Both final screenshots were inspected.
- Final renderer and scenario types pass in `types-07.log` and `scenario-06.log`.
  Original Harness, shell, API, Slots and Slot tests pass in the corresponding
  `multiline-search-*-02.log` files. Locale verification checks 2,684 messages and
  274 owned source files. Those gates precede only the final read-only dismissal
  focus correction; runtime, shared contracts and locales did not change afterward.
- `validate-multiline-search.py` checks 242 product inputs, 830 compiled files,
  all eight terminal private desktop launchers, process cleanup, retained failure
  evidence and all forty requirements. Its result is recorded in
  `multiline-search-final-validation.json`. No daily desktop profile or model
  configuration was changed.

Titles/metadata remain outside body search, and layout/nontext boundaries remain
explicit. Broader search performance, platform/input/accessibility qualification,
writing quality, interoperability, retention, complete synchronization, publication
and collaboration remain required. No complete program layer is accepted here.
