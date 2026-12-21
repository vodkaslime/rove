# Document columns

Date: 2026-12-11. Status: scoped Linux desktop qualification and affected regression passed; full editor program incomplete.

This increment addresses D19 in the [complete editor program](199-document-editor-program.md).
It does not complete everyday writing, personal knowledge workflows, Agent/module
composition or the program's cross-platform and sustained-use quality requirements.

## Experience and data

Native documents can arrange text, images, tables and other blocks side by side.
The slash menu creates two or three columns. A block's **Arrange in columns**
action wraps adjacent selected siblings without changing their identities or
payloads. Contextual controls add a column up to four, equalize widths, move
columns and stack the content back into ordinary blocks. A newly added column
receives the caret so typing can continue immediately.

The separator supports pointer resizing and Left/Right/Home/End keys. Resizing
changes two adjacent weights as one undoable operation. Pointer movement previews
only presentation; release checks the current parent, neighboring IDs and widths
before committing. It never replaces a captured body snapshot. Cancellation and
unmount restore temporary styles and release event listeners.

`roveColumns` contains `roveColumn` children. Layout wrappers have their own stable
IDs; columns contain the existing ordinary blocks and can contain nested layouts.
Column widths are relative weights, with a 15–85% range for an adjacent pair's
interactive adjustment. Invalid presentation values have bounded defaults. The
gap is a group property. Layout data uses the existing canonical local document,
autosave, source view, guarded Host writes, recovery, history and pane transactions.
No additional persistence service or runtime is introduced.

At a document container width of 520px or less, columns stack for reading and
editing. This does not rewrite saved order or widths. Resize handles disappear;
the layout and column menus remain available. Reading and comparison surfaces
hide mutating controls. Mutations recheck the existing document-lifetime and
read/conflict/source-draft guards.

## Maintained editor integration

Use BlockNote 0.57.1's MIT core layout schema and public React `renderFrame` API.
The core supplies selection, child validation, keyboard handling, original block
drag/drop and layout normalization. No dependency on the separately licensed
`@blocknote/xl-multi-column` extension is added, and its implementation is not
copied. The local frames supply presentation and layout actions only.

The group slot uses `display: contents` so the editor's React wrappers do not
collapse the columns into one flex item. Column actions observe parent/neighbor
changes through the existing editor-state subscription. Contextual menus support
outside-pointer dismissal and Escape. Errors from wrapping a selection remain
visible after the block menu closes.

## Interchange

HTML exports carry column weights and gap in ordinary layout markup, together
with a narrow-window stacking rule. Markdown stacks the blocks in reading order
and explicitly warns that column presentation is lost. Both packages retain the
complete canonical document and original assets. PDF uses the existing HTML
reading-copy pipeline. Layout wrappers are not serialized as unknown custom-block
fallback text. History decorations recognize layout nodes separately from their
descendant text blocks, avoiding duplicate inline differences.

## Evidence

- Build 03 and renderer types passed. The full desktop-05 Linux journey passed
  editing both columns, actual autosave, pointer/keyboard widths, equalization,
  reorder/add/stack and undo, slash and block-menu authoring, original pointer
  dragging between columns and the page, source edits, two retained panes,
  reading mode, exported assets/canonical data, independent HTML geometry and
  image loading, module/app restart, and an actual 520px Chinese/light window.
- All 253 editor tests pass in `document-columns-domain-02.log`. New tests cover
  identities/marks/resources/opaque fields, adjacent sibling selection, recursive
  stacking and layout-aware history decoration.
- The final build-06 `document-columns-desktop-07.log` journey passes the complete
  preceding workflow plus immediate typing in a new column, four-column controls,
  Escape/focus restoration, PDF text geometry and raster output, and standalone
  HTML/asset import without canonical data. Dark, actual 520px Chinese/light,
  independent HTML and PDF images were inspected. Renderer, Host and scenario
  types pass. Original integrity/API/Slot/locale gates pass: 2,078 EN/ZH messages,
  218 owned sources, 5,099 Harness files, eight shell files, 73 Slots and three
  catalog tests. Evidence: `document-columns-types-06.log`,
  `document-columns-host-types-01.log`, `document-columns-scenario-types-05.log`,
  `document-columns-gates-02.log` and `document-columns-build-06.log`.
- All 14 final-build desktop journeys pass in
  `document-columns-regressions-01.log`. Its columns journey additionally checks
  outside-pointer menu dismissal after returning from reading mode and read-only
  rich history previews. The other journeys cover native rich history, media,
  independent module blocks, both PDF workflows, portability, references, shared
  panes, source drafts/edits and all four writing/clipboard/table/search workflows.
  The strengthened final build-06 columns journey also passes in
  `document-columns-desktop-08.log`, including Home/End minimum/maximum widths,
  image containment, table overflow containment and complete width undo, followed
  by the complete interchange/lifecycle/narrow-window workflow. Its final dark,
  Chinese/light/narrow, independent HTML and PDF images were inspected.

Desktop-06 identified a rapid-Escape menu-dismissal failure after add/edit/four-column
operations. Native event handling reads the actual open state and reattaches when
returning from reading mode; desktop-07 verifies the correction.

The earlier desktop-01 failure was an ambiguous maximize-button test locator.
Desktop-02/03 exposed the real flex-slot rendering defect. Desktop-04 confirmed
cross-column movement but caught a test drop target using the text rectangle
instead of the block's top edge; desktop-05 verifies the corrected actual pointer
gesture. The first domain run caught an expectation that omitted the existing
editor boundary's empty default properties; preservation assertions now allow
that documented normalization and still compare all payloads and identities.

Use temporary profiles/workspaces for every journey. Daily configuration,
managed/frozen releases and the original Harness runtime remain unchanged. This
increment requires no real-model requests.

## Remaining scope

These results qualify the recorded Linux workflows, not arbitrary nested mixed
content, every external HTML consumer or cross-platform native input/drag behavior.
Columns belong to native structured documents. Direct Markdown retains its source
and has no equivalent canonical column syntax. More elaborate media layouts,
cross-document block movement, long-document performance, accessibility and the
other open three-layer requirements retain their full scope.
