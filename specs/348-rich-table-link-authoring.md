# Rich table link authoring

Status: scoped implementation verified on Linux. The three-layer program and all forty
requirements remain active and incomplete.

## User contract

The primary Markdown editor and private suggestion editor share link text,
destination and format controls. Users can insert, retarget, convert and remove
ordinary or Wiki links inside visual table cells without losing unchanged rich
labels or splitting cells. Labels shown in the form are readable text; changing
that text inserts literal characters, while leaving it unchanged retains authored
Markdown marks. Wiki aliases in tables use the required escaped separator.

Reuse the original Markdown parser, exact source ranges, CodeMirror history,
table focus, local-file autosave and private draft owners. Private changes must
remain private until explicitly posted and accepted. Both contexts restore focus
after apply/cancel and reject stale captures or unsupported destinations. The
original dialect still excludes Wiki aliases containing code, HTML or nested
links; unsupported conversions fail without writing a broken link.

## Reproduced gaps

The original Wiki transaction writes an unescaped separator in tables. It exposes
raw marks in the label input and flattens rich text when converting link syntax.
The private form omits the Wiki flag, format selection and removal, so retargeting
a Wiki link silently converts it. Four logic failures are retained in
`.artifacts/table-link-edit-logic-01.log` before implementation.

## Acceptance

Domain checks cover GFM cells, rich aliases, references, exact BOM/mixed endings,
unchanged no-ops, literal label edits, protected syntax and one-step undo/redo.
Real desktop checks must exercise both forms, exact local autosave, private draft
isolation, restart, posted review and EN/ZH dark/light presentation. Retain the
existing primary link, table editing, private structural suggestion and slash
insertion regressions. This increment does not establish full writing-product,
interoperability, accessibility or cross-platform acceptance.

## Implementation

The original link capture records whether the selected passage belongs to a GFM
cell and derives a readable label from authored inline syntax. Link transactions
add the table delimiter escape, retain unchanged rich source through both format
conversions, and escape explicitly changed label text. Existing source ranges,
post-edit validation and isolated undo transactions remain the owners.

Both editors use `MarkdownLinkFields` for text, destination and format. Web and
native identity destinations use ordinary Markdown; Wiki format is offered for
local references. The private form retains its captured view, selection and draft
identity, adds remove/cancel/apply and inline errors, and restores the original
table focus. It still writes only the original private draft. The primary dialog
retains its existing document search. English and Chinese copy is complete.

## Verified checkpoint and limits

All 75 affected logic/Host cases pass in `table-link-edit-logic-03.log`, including
the final transaction and domain-test source. Build 33 passes four distinct real
Electron workflows across desktop runs 58 and 60: primary link authoring, visual
table writing, private structural suggestions and slash content insertion. The
table workflow verifies exact mixed-ending files, styled Wiki/Markdown conversion,
retarget/removal, undo/redo, local autosave and reopening the actual saved link
after another restart. The private workflow retains rich table links across
draft restart, posting, independent-profile review, acceptance and exact undo.

All ten engineering gates in batch 28 and the corrected desktop fixture's type
check pass. Four final-build screenshots are inspected, including EN/dark private
editing and the primary link form in ZH/light at 620 pixels. The immutable record
is `.artifacts/rich-table-links-progress.json`: 618 captured inputs, 617 unchanged,
one documented test-only correction and 918 matching compiled outputs. No private
test process remains running, and prior evidence is retained unchanged.

Failed runs remain part of that record. Build 32/run 57 exposed the shared select's
ambiguous accessible name and an older document-search assertion that counted
format options. The wrapper exited 143; its private child finished with one pass
and three failures before owned-process cleanup and hash-verified restoration of
previous evidence. Build 33 fixes the select name and form spacing. Run 58 then
exposed a test helper expecting a plain-cell button on a linked cell; run 59
exposed an earlier-window locator reused after restart. The test-only correction
uses the existing linked-group Enter-to-edit route and reacquires the reopened
dialog. Run 60 passes without further production changes.

Wiki aliases containing code, HTML, brackets or vertical bars remain outside
supported authoring. Ordinary Markdown supports richer link content; unsupported
Wiki conversions fail before dispatch. The private form does not gain the primary
dialog's document search from this increment. Wider dialect/interoperability,
accessibility, other platforms and sustained-use acceptance remain open. This
checkpoint does not complete the three-layer program or establish Notion/Obsidian
parity.
