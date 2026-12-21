# Guided document and passage linking

Status: scoped implementation verified on Linux. The three-layer program remains
active and incomplete.

## User contract

Both primary Markdown and private suggestion link forms offer the same searchable
mixed-library document chooser. Whole-document insertion remains a single result
selection. An optional passage scope lets users choose a document, search its
headings or existing paragraph anchors, and insert a link to that exact passage.
Native documents expose their original stable block IDs. The chooser never adds
anchors, changes a referenced document, opens hidden tabs or publishes a draft.

Reuse original search, guarded source reads, pending buffers, document navigation,
source transactions, private drafts and undo. Ordinary Markdown links remain
relative and correctly encode paths/fragments. Native destinations retain their
canonical identity. Unchanged rich labels remain authored source. Blank labels
use the selected document or passage's readable name.

All results have keyboard navigation, explicit accessible names and EN/ZH copy.
Escape backs out of passage/document selection before closing the link form.
Canceled or superseded reads cannot select a destination later. A changed source
must be refreshed before a captured passage can be selected, preventing duplicate
heading positions from silently changing meaning. Original destination-owner
checks still run when applying the link.

## Acceptance

Check Unicode/encoded paths, duplicate headings, named blocks, native nested block
identities, exact source retention, pending edits, changed-source refusal and
owner disposal. Real desktop workflows must cover pointer/keyboard selection,
actual navigation to chosen passages, primary autosave/undo, private isolation,
restart, acceptance, cancel/focus and narrow localized presentation. Previous
link, table, private suggestion and content-insertion workflows remain regressions.
Unanchored Markdown paragraphs are not made addressable by rewriting them.

## Implementation

`MarkdownLinkPicker` is shared by both original link forms. Whole-document mode
keeps immediate selection; passage mode reads the selected source, offers a
searchable list and revalidates it before choosing. The active query and selection
survive locale/appearance changes. Each list has a named combobox, listbox,
selected option and keyboard navigation. Escape returns to the document stage,
then to the link fields, before closing the form. Search results are bounded;
larger passage lists ask the user to refine their query.

`link-passages.ts` enumerates Markdown identities through `markdownAnchors`, the
same owner used by navigation. It does not invent another slug algorithm, create
anchors or offer colliding/over-limit identities as distinct destinations. Native
choices preserve original nested block IDs. `markdownLinkHref` shares the existing
relative path generation with completion and retains canonical native links.

The controller uses existing guarded file and native source readers, including
pending buffers. Captured source bytes and versions detect changes that a saved
version alone cannot identify. The picker refreshes a changed source and requires
another explicit choice. Canceled, superseded or disposed picker reads cannot
finish a selection. Applying still uses the original primary/private target,
history, focus and storage checks.

## Verified checkpoint and limits

All 80 affected logic/Host cases pass in `guided-passage-links-logic-02.log`.
Build 34 passes five distinct real Linux Electron workflows in desktop runs 61
and 62: the new guided journey plus original primary link authoring, table writing,
private structural suggestions and slash insertion. All ten engineering checks
in gates 29 pass. Three final-build screenshots are inspected.

The new journey adds a duplicate heading while its source chooser is open. The
captured choice is refused; after explicit reselection, actual navigation and
typing at the destination prove that the correct duplicate heading was selected.
Undo restores the exact target file. Private whole-document and nested-block
selection preserve rich labels, undo, cancellation focus and unchanged primary
files. The draft survives app restart, then posting and acceptance; following the
accepted link places the actual DOM selection in the chosen native block without
rewriting its file. A 520-pixel Chinese/light window retains the open query and
inserts a named Markdown paragraph link with exact local autosave and undo.

`.artifacts/guided-passage-links-progress.json` is the immutable qualification
record: all 622 captured inputs are unchanged, all 918 compiled outputs match,
actual final source/native files retain their expected bytes, and all prior
checkpoint records remain intact. No private desktop process remains running.

This adds guided links to existing addressable passages. It does not automatically
make arbitrary Markdown paragraphs addressable or add guided Markdown embeds.
Large source catalogs, broader dialect/interoperability, input/accessibility,
other platforms and sustained use remain outside this checkpoint. All forty
requirements and complete three-layer acceptance remain active.
