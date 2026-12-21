# Native file intake into Markdown tables

Status: scoped Linux implementation and qualification complete. The complete
three-layer program and all forty requirements remain active.

## User contract

Dropping local files from the file manager onto a visual Markdown cell imports
them through the original attachment queue. The selected cell receives the files
in transfer order, preserves neighboring content and remains an ordinary GFM
table. Images, audio/video and PDF use the existing inline media presentation;
other files retain portable local links. Adjacent attachment labels and prose
stay separated without adding table rows or changing unrelated source bytes.

Primary files retain original local autosave, source access and history. Private
suggestions retain their own draft and history; importing does not modify the
primary file. Removing the donor folder or restarting Rove must not break the
imported bytes. Read-only primary cells refuse native file drops. Existing
provider receipts, retry/cancel, stale insertion recovery, resource leases and
Host ownership remain authoritative. No replacement importer or editor is added.

## Findings and implementation

Production Electron run 37 uses the existing isolated Nautilus/XTest fixture,
with a genuine trusted drop containing an image, PDF and text file. Both primary
and private journeys reach the intended cell and preserve transfer order, but
fail at PDF reading. The queue generates an ordinary PDF link, while the existing
inline reader requires an embed. The screenshot also shows adjoining attachment
labels with no separator.

The shared controller now generates an embed for an imported PDF, alongside its
existing image/audio/video treatment. Generic files remain ordinary links. The
shared table insertion planner separates new links from adjacent content using
the maintained parser's cell-content boundaries. Authored whitespace, escaped
pipes, line endings and neighboring cells are retained. This path serves drops,
clipboard files, the attachment picker and private suggestions through their
original owners.

The first logic batch exposes an empty-cell boundary regression in the spacing
change: parser cell ranges include delimiters. Content-node boundaries and the
first matching cell now avoid inserting padding against an empty cell's pipe.
The failed batch is retained. Build 22 contains the final production changes.

## Verified checkpoint

All 75 affected logic cases pass in `table-native-intake-logic-02.log`, covering
the original attachment queue, table/container boundaries, source replacements
and private suggestions. Desktop 39 passes both genuine file-manager workflows;
desktop 40 passes all six related regressions on the same build-22 executable:
content insertion, attachment resources, structured suggestions, table media,
ordinary native/Markdown file drops and independent private PDF reading.

The two new workflows compare actual imported bytes, ordered trusted File
payloads, unchanged table structure and exact source. They exercise original
per-file undo/redo, primary read-only refusal, private isolation, removal of the
donor folder, actual app restart, suggestion posting/acceptance and whole-document
undo/redo. Six screenshots were inspected, including actual file-manager
selection and narrow Chinese/light results. PDF pages are visibly rendered.

Desktop 38 reaches successful imports and original undo/redo, then fails because
the fixture copies all source and expects a visual table while that range remains
selected. Desktop 39 collapses the selection with the ordinary keyboard command
before returning to Live Markdown. This fixture correction is the sole changed
input among the 609 captured build inputs; 608 inputs and all 918 compiled outputs
match. No production source changed after the build.

All ten engineering checks pass in gates 17: four TypeScript configurations,
3,133 EN/ZH entries, eight installed editor patches, Harness, API, Slot and shell
integrity. The final corrected desktop fixture also passes its own repeated
TypeScript check. There are no live private desktop processes. The immutable
`.artifacts/native-markdown-table-intake-progress.json` records the exact hashes,
eight distinct passing workflows, inspected screenshots, independently retained
files/assets, preserved prior records and failure boundaries. Earlier failed runs
and evidence remain unchanged.

## Acceptance and limits

Use actual file-manager gestures in a private Linux desktop, independently verify
trusted File payloads, and compare imported bytes with donor originals. Exercise
mixed files, exact GFM structure/source, per-file undo/redo, read-only refusal,
private isolation, draft/app restart after donor removal, suggested acceptance
and whole-document undo, and narrow Chinese/light controls. Recheck existing
native/Markdown drops, table media, private structured suggestions and source
attachment recovery; run affected logic and existing engineering gates.

The existing source queue commits independently undoable file receipts. This
increment does not replace it with an atomic multi-file transaction. Single-step
batch undo, excessive spacing between stacked cell media, constrained private
reading space, wider file-manager/codec/provider coverage, native Wayland, other
platforms and complete three-layer acceptance remain open. Native and Markdown
files retain their existing formats; this checkpoint does not establish complete
Notion/Obsidian usability or interoperability parity.
