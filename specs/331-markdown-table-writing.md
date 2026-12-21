# Writing inside Markdown tables

Status: scoped Linux qualification complete on build 04. Advances D02/D07;
all forty program requirements and full three-layer acceptance remain open.

Visual Markdown cells should offer the same common inline commands as prose:
bold, italic, strike, inline code and the existing link editor. Keep source access,
cell navigation and ordinary GFM files. Shift+Enter inserts a cell line break;
Tab/Shift+Tab and Enter continue cell navigation. Compact contextual controls and
Alt+F10 provide pointer and keyboard access without another permanent app toolbar.

Reuse the original Markdown formatting/link planners, CodeMirror source/undo,
Host autosave, guarded edits and private suggestion draft owner. Cell selection
must map escaped pipes and displayed line breaks to original source offsets.
Do not add a document serializer, table persistence format or secondary editor.

Required qualification: nested/partial formatting and links, pipe/line-break
selection, empty/ragged cells, exact BOM/mixed-ending local files, undo/redo,
keyboard and actual clipboard interactions, manual-save and stale/read-only
boundaries, private suggestion isolation, restart and narrow EN/ZH presentation.
Markdown column widths, merged cells, richer media and full spreadsheet fidelity
remain separate gaps; these commands do not establish full rich-cell parity.

## Implementation

Visual cells use the original Markdown emphasis/code and link planners with
UTF-16 selection projections. Displayed escaped pipes and HTML line breaks map
back to the existing CodeMirror source. Selection direction, original source
undo and local saving remain authoritative. Ordinary typing retains untouched
break spellings and cell padding. A cell-owned cached projection avoids parsing
unchanged break content again on each presentation update.

The existing table controls expose compact inline actions only while focused.
Ctrl/Cmd+B, I, E and Shift+X apply common formats; Ctrl/Cmd+K opens the existing
link editor. Alt+F10 reaches the cell controls, arrow keys traverse them, and
Escape returns to the cell. Shift+Enter inserts a cell break without adding a
row; Tab/Shift+Tab and Enter retain their original navigation. Empty cells accept
format markers and continued typing. Link destinations containing pipes are
percent-encoded so they cannot create a GFM column.

The original prose tooltip is suppressed while the visual table owns the
selection, preventing duplicate formatting controls. Source editing still has
its original tooltip. The primary editor's capture handler leaves textarea undo
to its original widget; private suggestions keep their existing independent
draft/history owner. Link-dialog completion/cancellation returns focus to the
same live cell. Read-only, detached and composing cells cannot dispatch inline
commands. No new Host operation, runtime, permission or persistence layer exists.

Cells still edit inline Markdown while focused, with formatted inactive previews.
This is not a full contenteditable rich-cell editor. Embedded cell media,
following cell-preview links, merged cells, persistent Markdown column widths,
full spreadsheet fidelity and broader accessibility/IME/platform qualification
remain open. The original table/paste bounds remain unchanged. Ordinary inline
links use the existing grammar; this increment does not broaden Wiki dialects.

## Investigation and evidence boundaries

The initial 37 relevant cases and six added projection/formatting cases passed.
Type checking caught nonstandard textarea composition-handler properties; they
were replaced by actual composition event listeners before desktop qualification.
Build 03 passed the new writing journey and all four original regressions.
Screenshot review then found a duplicate prose tooltip. Final build 04 suppresses
it, uses the standard link icon, preserves authored break tags during typing,
caches unchanged cell projections, and adds direct private-suggestion commands.
Seven new cases now contribute to 44 passing logic cases.

Run 02's outer wrapper exited 143 while its independent private desktop continued
and finished all four tests with exit 0. Its original evidence was subsequently
restored and verified, with the exact separate result retained in
`.artifacts/table-writing-collected-02.json`. It is not a successful terminal outer
launcher. Final-build acceptance uses separately completed private launchers.

Run 05's outer wrapper also exited 143 while its private test finished with exit
0. Run 06 was inadvertently launched before that independent completion was
checked; the two private desktops briefly overlapped. Their profiles remained
separate, product outputs were unchanged and both earlier fixed-path evidence
inventories were restored and verified. One run-05 screenshot was retained through
run 06's temporary evidence directory. The exact collection and overlap records
are `.artifacts/table-writing-collected-05.json` and
`.artifacts/table-writing-overlap-05-06.json`. These two runs are supporting
records, not the serial final acceptance runs.

## Final qualification

All 44 affected logic cases pass in `.artifacts/table-writing-logic-04.log`,
including seven new selection/format/link/encoding cases. Renderer, Electron,
scenario and private-suggestion types pass. Original Harness, shell, API, Slot
contracts and scanner tests pass, along with all 3,032 EN/ZH messages.

Five distinct Linux desktop workflows pass on unchanged final build 04 through
five separately completed serial private launchers:

- Run 03: new cell formatting, nested marks, keyboard/control focus, original
  link insertion/removal/cancellation, escaped pipes, authored break spelling,
  Shift+Enter, empty-cell writing, exact BOM/mixed-ending files, undo/redo,
  read-only/source modes, restart and 620px Chinese/light presentation. The
  duplicate prose tooltip is explicitly absent.
- Run 04: strengthened private structural suggestions. Actual cell formatting,
  link insertion and undo leave the primary file unchanged. Existing private
  images, draft restart, independent review and accepted source continue passing.
- Run 07: original visual tables, including native TSV/HTML clipboard, cell/row/
  column edits, original source undo, nested tables, outside changes, manual-save
  preferences, search, composition-event boundaries and module/app restart.
- Run 08: original prose selection formatting, rich nesting, keyboard focus,
  independent panes and restart.
- Run 09: original link authoring, styled labels, local identities, guards,
  saving, panes and restart.

The immutable checkpoint `.artifacts/table-writing-validation.json` retains
348 unchanged build inputs, 896 matching compiled outputs, exact scenario hashes,
five zero-exit private launchers and four inspected final-build screenshots.
The runner now refuses another desktop while an earlier private session remains.
Historical wrapper/overlap records above remain separate and are not substituted
for final acceptance. Earlier fixed-path evidence is restored and verified.

No owned test desktop remains, no model inference occurred and daily profiles or
model settings were not changed. These are scoped Linux results; they do not
complete D07, any full layer, Notion/Obsidian parity or the forty-item program.
