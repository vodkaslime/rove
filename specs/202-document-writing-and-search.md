# Document writing controls and search

Date: 2026-12-11. Part of the [complete editor program](199-document-editor-program.md).
This increment improves everyday writing. It does not complete any of the three
layers, establish general Notion/Obsidian parity, or replace remaining media,
interoperability, Agent, module-extension and delivery requirements.

## Editing behavior

The structured editor exposes paragraphs, headings, nested lists, checkboxes,
quotes, dividers, toggles, code and note/tip/warning callouts. The slash menu is
searchable. Selection controls include inline code alongside ordinary formatting.
Block menus provide duplicate, move up/down and delete in addition to the native
color and table-header controls. Native pointer dragging remains available.

Ctrl/Command D duplicates the selected block or selected root blocks. Descendants
are not duplicated twice, and each new structural block receives a new ID. Unknown
fields and media references survive duplication and undo/redo. Arbitrary strings
inside extension payloads are not assumed to be structural IDs and are not
rewritten. Ctrl/Command Shift D remains the workspace's terminal split shortcut.

Image details expose alternative text, caption, filename, width and replacement
upload. The original viewer displays natural image dimensions. Native pointer
resizing remains available. Applying a details form refuses an image that changed
since the form opened. Changes use ordinary editor transactions, undo and guarded
local autosave. Dialog and menu actions return focus to the editor after teardown.

Tables retain the mature engine's cells, row/column menus, keyboard movement,
tabular paste and pointer column resizing. Custom icons give row and column
handles accessible names. Rove does not replace the table editing engine.

## Find and replace

Ctrl/Command F opens search in the current structured document. Ctrl/Command H
opens replacement, also available under Document actions. Repeating either
shortcut focuses the search field. Escape closes search and restores editor focus.

Search highlights results, reports the active result/count and offers previous /
next navigation with Enter and Shift Enter. Options include case sensitivity,
whole words and regular expressions. Invalid expressions cannot replace content.
Zero-width regular-expression results count and navigate without looping on the
same position. Navigating to text inside a closed toggle reveals its ancestors
through the native toggle controls; this does not rewrite the document content.

Replacement acts on the selected result or all results in the current document.
Each replacement action is separated from typing in undo history. Capture-group
references are supported in regular-expression replacements; ordinary replacement
text treats dollar signs literally. Searching and changing options alone must not
save a new document revision. Closing the search removes its highlights.

The engine works on editable body text, including table cells and nested blocks.
Title discovery remains in the document library. It does not rewrite image alt
text, URL targets, attachment names, unknown-block payloads or other metadata.
Matches do not span separate text blocks. Source-buffer search is independent.

Replacement retains existing block IDs, properties, tables and unrelated content.
A non-inclusive mark such as a hyperlink is retained when it covers all replaced
text. A link covering only part of a match, or different addresses across a match,
is not extended over the new text. Capture-group content retains its own marks.

## Layout and integration

Search controls stay at the top of the scrolling document and wrap in narrow
panes. Floating formatting controls are hidden while search is open so they do
not cover the selected match. EN/ZH labels use the original shared dictionaries.

The narrow-pane library is a temporary overlay, separate from the user's wide-pane
library preference. Zero-width measurements during docking are ignored. Entering
a narrow pane closes the overlay; opening a document there closes it as well.
Returning to a wide pane restores the wide-pane choice.

The workspace frame uses clipping without becoming a scroll container. Previously
the off-screen file sidebar increased its scrollable width; native focus and
scroll-into-view could shift the entire terminal/editor workspace sideways. The
resulting ancestor scroll also withdrew BlockNote's floating table handles.
Scrolling remains owned by the individual panes and the sidebar.

BlockNote's Mantine stylesheet is an import graph. The original Harness inline
CSS loader compiles one sheet without resolving that graph, so an editor-local
virtual stylesheet bundles the imports before the existing lifecycle injects
the resulting string. The desktop fixture rejects unresolved CSS import rules.
Dark highlighting uses readable background/text colors.

Search uses the maintained MIT-licensed ProseMirror search package via BlockNote's
public extension and transaction APIs. A small query adapter preserves links at
replacement boundaries. The tracked pnpm patch fixes one parser condition that
otherwise dropped leading escaped dollar signs; source and both distributions
carry the same change. License details are in `THIRD_PARTY_NOTICES.md`.

Original Cordis ownership, Harness activation, Settings, guarded filesystem
writes and module teardown remain in place. This increment does not evaluate a
model, modify the daily desktop profile, or regenerate a frozen desktop runtime.

## Acceptance

The writing desktop suite exercises actual local files and independent temporary
profiles. Its journeys cover block editing and pointer reorder; clipboard and
image controls; rich prose and table operations; and structured find/replace with
undo, restart, preserved metadata and Chinese/light/narrow layouts. Clipboard
journeys restore the previous system clipboard in a finally block.

Chromium composition and synthetic File drop are narrower evidence than testing
an operating-system input method and file-manager drag/drop. Cross-application
formatting fidelity, broad accessibility, large-document responsiveness, crash
qualification and packaged delivery remain open. Final run records belong in
the program ledger and [capability audit](200-document-editor-capability-audit.md).
