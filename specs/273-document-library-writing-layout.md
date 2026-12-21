# A quieter document library

Status: scoped Linux desktop acceptance recorded; broader editor program incomplete.

The previous writing screenshots show a clipped document-range label, three
competing control rows and a library squeezed to 155 pixels beside the text.
This increment addresses the ordinary writing surface in layer 1 without removing
search, folder scoping, metadata filters, favorites or file-management workflows.

## Interaction

- One library heading contains its secondary actions: create a folder, select
  documents and move the selected folder. Native details owns the menu; the
  existing editor-menu hook handles outside pointer/focus dismissal. Keyboard
  arrows and Escape expose the same actions and restore the trigger.
- Search remains immediately available. The all/recent/favorites selector has
  its own full-width row. Folder and metadata/date/reuse filters appear on demand.
  Active advanced filters remain visible when their controls are collapsed and
  can be cleared without reopening them. Escape closes filters before navigation.
- Ordinary list rows show the title and local path. Full-text searches also show
  matching excerpts. Titles can occupy two lines, with their complete value in
  the native tooltip; paths still disambiguate equal titles.
- Panes up to 640 pixels use a dismissible navigation overlay instead of reducing
  both the library and writing widths. Opening it focuses search; Escape, its
  close button and outside click return focus to the library toggle. Choosing a
  document closes the overlay and returns focus to its writing surface. Wide-pane
  visibility preference and in-memory search/filter/selection state remain owned
  by the existing view through resize and temporary hiding.

The overlay is ordinary navigation, not a new writing mode. The existing
DocumentSession, file controller, original Settings/Store, Cordis lifecycle,
filesystem permissions and guarded saves retain their responsibilities. No
runtime, storage or model configuration is changed.

## Acceptance

Exercise actual native and Markdown files in a private Linux desktop: full-text
search, all/recent/favorites, folder/tag filters, visible collapsed filter state,
clear, keyboard menus, selection and file actions. Inspect both full-width and
narrow EN/dark and ZH/light presentation, including actual dropdown/title geometry,
focus and outside dismissal. Type after navigation and verify exact local saving,
undo, module lifetime and app restart. Run affected library, file-move/Trash,
reuse, creation, settings and reading regressions through their real controls.

Tests must follow the new action/filter entry points instead of forcing hidden
controls or removing file-content assertions. Preserve failed evidence and
record product/scenario build boundaries. No desktop build may run while a
verification instance is active.

The full editor program remains active: larger-document response targets,
mixed-library/media-heavy scale, broader input/accessibility and interoperability,
retention, publication, synchronization and collaboration are still required.

## Recorded development evidence

The first renderer check found an optional search-text access and newly added
locale keys before rebuilding the existing runtime declarations. The text access
is now guarded; the normal desktop build refreshes the locale types. Both final
build-01 renderer and scenario checks pass. The initial log is retained as
`library-layout-renderer-types-01.log`.

Desktop runs 01 and 02 reproduced a real focus bug in build 01. Returning from
Markdown to native writing selected the title because a CSS selector list follows
DOM order, not the requested selector order. Run 02 records the actual focused
textarea in `focus.json`; the evidence contradicts an initial timing hypothesis.
Build 02 explicitly prefers the writing body before falling back to the title.
It also returns focus to the library toggle when resize hides the focused library.

The complete new build-02 journey passes in `library-layout-desktop-03.log`, with
exact native/Markdown saves and undo, filters, keyboard menus, overlay dismissal,
focus, wide/compact preferences, module disable/re-enable, app restart and
Chinese/light presentation. Its three screenshots in `library-layout-desktop-zId0ih`
were inspected: the document-range selector is readable, filtered scope remains
visible, narrow writing retains its width and expanded filters fit the overlay.
The tab strip still truncates long names and more general writing quality remains
open. These screenshots do not establish complete accessibility or parity.

Build 03 limits the new body-focus handoff to library choices. Tab navigation
retains focus in its tab strip; the extended journey checks both native/Markdown
arrow-key directions. The 17-case build-03 regression passes fifteen cases and
exposes two remaining failures in `library-layout-desktop-04.log`:

- The existing file-organization journey's final Chinese step still addresses
  the old standalone folder action. It now enters the actual library menu and
  uses the shared locale dictionary. No file, media, history or conflict assertion
  was removed. The complete journey passes on unchanged build 03 in run 05.
- The existing source-reading journey loses the visible passage after maximizing
  a pane. This is a product failure: a line-start scroll snapshot can preserve a
  negative offset larger than the line after its wrapping changes. Build 04 uses
  the existing `captureSourceViewport` helper to retain the actual visible source
  position when ordinary scrolling establishes a new navigation anchor. Original
  CodeMirror effects still move the view; caret, file text, undo and persistence
  ownership are unchanged. The original failed reading assertions remain intact.

## Final qualification

Build 04 changes only `source-scroll.ts` from build 03. The complete original
source-reading journey passes twice in `library-layout-desktop-06.log`, retaining
the failed assertions from run 04. All nine final related desktop cases pass in
`library-layout-desktop-07.log`: the new library journey, file organization, mixed
library, independent/shared panes, appearance, Markdown creation, metadata and
reuse. This is eleven final-build cases, including the two reading repetitions.
All seventeen distinct affected workflows have passing evidence across builds
03 and 04; there was no single seventeen-case final-build run.

The final editor domain suite passes all 479 cases in
`library-layout-domain-02.log`. Renderer and scenario types pass in their `-05`
logs. `library-layout-gates-02.log` records complete EN/ZH copy, original Harness
and shell integrity, generated API/Slot freshness and all three Slot tests.
No product source changed after build 04; all 221 scoped input hashes match.

The three final library screenshots in `library-layout-desktop-TGvgfK` were
inspected: the range label and active filter scope are readable, ordinary lists
are quieter, compact writing retains its width and Chinese/light filters fit
the overlay. The two inspected reading screenshots in `library-layout-reading-04`
retain the visible source passage through font/wrapping and maximization changes,
independently of the caret. A partially visible passage may remain at the top;
the acceptance does not require moving its whole paragraph to the top edge.
Long tab names still truncate, wider drawer composition remains open and the
global shell's narrow diagnostic text can wrap. These screenshots do not establish
general shell-layout or accessibility acceptance.

`library-layout-process-audit-04.json` records all seven private launchers as
terminal and no live owned processes. Failed runs 01, 02 and 04, the original
type-check failure and copied failure artifacts remain available. The final
`library-layout-verification-04.json` records exact product, scenario, output,
documentation and evidence hashes with their build boundaries. No build or test
uses daily profiles or local model inference. This is scoped editor verification,
not a whole-repository release or acceptance of Notion/Obsidian parity.
