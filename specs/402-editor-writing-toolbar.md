# Visible writing controls

Date: 2026-12-18.

## Purpose

Formatting must be discoverable before the user has written or selected text.
The editor now provides a compact writing toolbar for native documents and
Markdown, complementing its existing selection toolbar, block menu, slash menu
and keyboard shortcuts.

## Interaction

- The toolbar belongs to each writing pane. Native documents keep it at the
  top of their content scroller; Markdown keeps it above the mounted editor.
  Reading mode and non-Markdown source files do not show writing controls.
- Body text, headings, bold, italic, bullet lists, checklists and links have
  visible entry points. Numbered lists and quotes are in the style selector.
  Selected formats use neutral active states, with accessible names and
  keyboard navigation. The same layout and semantic colors serve English,
  Chinese, dark, light and narrow panes. Control groups use spacing, without
  divider lines or a border below the writing toolbar.
- Insert opens the original Harness menu. Native items call the existing
  BlockNote insertion actions, including module-provided content. Markdown
  exposes the existing attachment, link-card, embed and fragment workflows,
  plus table, code, divider, math and diagram templates shared with slash
  completion. Basic styles are not repeated in the native insertion menu.
- Clicking a format retains the editor selection and returns focus for typing.
  Menus support keyboard navigation and Escape returns to their trigger.
  Native link editing uses BlockNote's public link operations, preserves an
  existing label, and refuses a stale document/selection or unsupported URL.
- Markdown block changes retain selected prose, selection direction, line
  endings and undo. Insertions preserve the current text and occur after the
  enclosing block, including when the caret is on an empty code-block line.
  Metadata, literal source, tables, technical content and structurally complex
  list conversions are protected rather than rewritten by a line formatter.
  Existing source, block and selection controls remain available.

## Ownership

BlockNote and CodeMirror continue to own editing, selection, history and focus.
The existing controller, document sessions and pane identities own routing,
autosave, read-only state and local persistence. No storage format, Agent
runtime, module lifecycle or external configuration contract changes.

Toolbar state reads the existing syntax tree. Technical-content checks parse
bounded selected prose, with per-document caching, rather than reparsing an
entire math-bearing note after every keystroke.

## Validation

The final source build passed 101 focused unit tests and all three Linux
desktop journeys. Renderer types and English/Chinese verification also passed.
The dark/wide and Chinese/light/narrow screenshots were visually inspected.
Evidence is retained under `.artifacts/writing-toolbar-*`:

- Desktop build, renderer type checks and English/Chinese message verification.
- Focused unit coverage for Markdown formatting, insertion, slash commands,
  container preservation, line endings, selection direction and undo.
- A desktop journey covering native and Markdown toolbar actions, immediate
  typing, link insertion/editing, local saves, table/code insertion, reading
  and source visibility, independent panes, and Chinese/light/narrow menus.
- Existing native writing and Markdown selection-formatting journeys. The
  latter now reaches advanced find through the current application search UI.

This is a scoped writing-interface change; it does not claim broader editor
program completion or cross-platform qualification. Tests use isolated local
profiles/workspaces and no model inference.
