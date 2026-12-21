# Adaptive editor panes

Status: scoped Linux desktop acceptance complete. The three-layer editor program
remains open.

Make writing usable at the editor pane's actual width, including a 520-pixel
application with the terminal and editor side by side. Preserve the existing
module layout, original editor/Settings lifecycle and document formats.

## Behavior

- Native document titles display their complete value with natural wrapping.
  Enter moves into the existing document; composing Enter remains owned by the
  input method. Pasted title line breaks become spaces, preserving a single title.
- Native and live Markdown surfaces reduce excess margins and heading scale in
  narrow panes without reducing the configured body font or rewriting content.
- Library, document tabs, new document/file and existing action menus stay
  reachable. Secondary toolbar commands move into those same menus at narrow
  widths; keyboard access and wide-pane direct controls remain available.
- Saving state and Markdown view choice remain visible. Ancillary source details
  move into the action menu in compact panes. Pending selection/recovery actions
  remain available rather than being clipped by a scrolling footer.
- Small Markdown tables use readable compact cells. Larger tables scroll inside
  their own surface; cell focus, Tab navigation, editing and undo remain intact.
  Narrow tables keep one action row, with alignment and source access in the
  existing table menu. Wide tables retain direct controls for those same actions.
- Resizing does not change saved source, local autosave preferences, active
  documents, reading positions or module layout.

## Acceptance

Use isolated native desktop profiles with the existing private desktop launcher.
Record the original clipping, then exercise actual narrow/wide window sizes,
title editing and Enter, menu actions/settings, tab switching, Markdown tables,
local files, undo, dark/light EN/ZH presentation and application restart. Inspect
screenshots and geometry; a hidden command or clipped control is not accepted.
Rerun native input because the title control changes, and affected writing,
navigation, source-reading and table journeys. Run types and original gates.
Preserve failed runs and exact product-build boundaries. No model inference,
daily settings changes or new focus mode.

## Implementation boundary

Native titles use a content-sized textarea with the existing title update owner.
The Enter handler explicitly respects composition and focuses the original block
editor. Native document canvases use their own container width for title scale
and page insets; the configured body font remains unchanged. Live Markdown keeps
the original CodeMirror buffer, theme and measurement ownership, with responsive
presentation variables for insets, heading scale and minimum table-cell width.

Secondary toolbar commands move into the existing action menus. Source menu
controls use an unnamed container query because their portal belongs to the
document toolbar's CSS module; locally scoped container names cannot cross that
boundary. File details remain readable in the action menu, with primary state
and Markdown mode retained in the compact footer.

The original Markdown table owner uses its existing ResizeObserver to place its
single alignment select and source button in the toolbar or table menu according
to available space. Controls and selected-column state are retained. A focused
control is refocused after relocation; broad focused-control resizing remains
outside the recorded acceptance. Menus stay within the table's width. These
changes add no runtime, document store, module-layout policy or writing mode.

## Linux acceptance and retained failures

The final product build is `adaptive-editor-panes-build-03.log`. Later changes
are test fixtures and documentation only.

`adaptive-editor-panes-desktop-05.log` passes the complete writing journey against
build 03. Its artifacts are `.artifacts/editor-responsive-1GAXXp/`. At an actual
520-by-780 app size, both native and Markdown toolbars measure 231 pixels wide
with no horizontal overflow and a 132.5-pixel tab strip. The title displays its
complete value, accepts pasted text with line breaks normalized to spaces, saves
locally and moves focus into the document on Enter. The test opens the compact
switcher, file browser, preferences and search through actual controls.

The simple two-column table fits without horizontal scrolling; the four-column
table retains independent horizontal scrolling and reaches its final cell.
Compact alignment changes and source editing work, undo restores exact original
Markdown, and ordinary cell editing/Tab/undo preserves the source. Window resizing
to 1440 pixels restores direct toolbar controls. Application restart retains the
complete title, native body and original Markdown. Dark/wide and Chinese/light
520-pixel screenshots were inspected. No page errors or model requests were
recorded by this journey.

`adaptive-editor-panes-native-03.log` passes all three real IBus/libpinyin journeys
on build 03. Its artifacts are `.artifacts/editor-input-method/run-zsbqz05t/`.
The updated title journey records a separately identified composing Enter check
during actual pinyin input, followed by native Return after commitment to enter
the body. Prose, titles, lists, heading shortcuts, tables, metadata, candidate
navigation, saved files, visible restart and Chinese/light narrow input pass.
There are 18 trusted starts and 125 trusted updates. Electron's 18 untrusted
composition ends and the five supplemental untrusted keydowns remain in the
records, with no page errors. The native/renderer screenshot and event boundaries
from spec 259 still apply; this is not cross-platform qualification.

All twelve affected desktop cases have passing evidence with explicit boundaries:

- `adaptive-editor-panes-regressions-01.log` passes ten of twelve cases on build 02.
  Seven native-document cases cover local documents/images, reading positions,
  multiple views, formatting, clipboard, tables and find/replace. They precede
  only the final Markdown table compact controls/80-pixel minimum-cell changes.
  The other three passing cases overlap the final source regressions below.
- The two failures expect compact settings/switcher commands at their former
  toolbar positions. Their fixtures now actually open the corresponding menus
  and use the commands. They are not skipped or removed.
- `adaptive-editor-panes-regressions-02.log` passes four of the five final-build
  source cases, including both corrected command journeys, external-file recovery
  and source reading continuity. Its table fixture mistakenly uses an English
  region locator after changing the locale to Chinese.
- `adaptive-editor-panes-regressions-03.log` passes that complete table journey
  after locating the localized region, against unchanged build 03. Together the
  final runs cover all five directly affected source cases, including manual
  preferences, outside configuration, conflicts, exact source, table operations,
  detached-widget lifetime and module/application restart.

The dedicated unsuccessful runs remain available:

- Desktop 01 reproduces title clipping on the prior spec-259 build.
- Desktop 02 reaches the new title behavior on build 01 but exposes the real
  CSS-module container-name boundary that hides portalled compact menu entries.
- Desktop 03 uses build 02 and exposes 12 pixels of unnecessary small-table
  overflow. The final minimum-cell presentation fixes it without squeezing large
  tables into unreadable columns.
- Desktop 04 uses build 03 and fails a fixture assuming undo leaves the table in
  raw-source mode. Undo correctly restores the earlier selection and visual table.
  The final fixture first proves raw-source access, then verifies exact undo and
  continues editing the restored visual cells.

Renderer and scenario types pass in `adaptive-editor-panes-*-types-final.log` and
`adaptive-editor-panes-types-final.log`. The original i18n, generated API, Slots,
Harness, shell and Slot-test gates pass in their `adaptive-editor-panes-*-final.log`
files. This increment does not claim a new editor-domain-suite run. Prior
screenshots and build-02 evidence are preserved in separate artifact directories.
The final validation and owned-process audit are
`.artifacts/adaptive-editor-panes-validation.json` and
`.artifacts/adaptive-editor-panes-process-audit.json`.

## Remaining program

The minimum comfortable width still depends on document content, configured fonts
and surrounding modules. This acceptance is a tested 520/1440-pixel Linux journey,
not universal layout, input or accessibility parity. Larger media/embedded layouts,
broader focused-control resizing, other engines/platforms, long documents and
sustained-use performance remain open. So do safe retention/cleanup, cross-workspace
libraries, wider interoperability, expanded module APIs, linked publication,
synchronization and collaboration under specs 199/200. The full goal stays active.
