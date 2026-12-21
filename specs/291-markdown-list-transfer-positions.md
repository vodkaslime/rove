# Transfer content into Markdown lists

Date: 2026-12-14. Status: scoped Linux acceptance complete; full program incomplete.

Continue D03/D05/D06 of the complete editor program. Cross-file transfers must
offer positions between actual Markdown list items, including nested lists.
The existing placement picker, pointer destination, preview and durable undo all
refer to the same version-bound structural position. Same-file selection drops
continue to use ordinary CodeMirror editing.

Reuse the maintained parser and original transfer planner/journal. Preserve
untouched destination bytes, source removal boundaries, local assets, stable
references and exact undo. Transferred paragraphs and technical blocks become
list items; transferred lists contribute their immediate items while retaining
nested content. The existing destination determines list markers and numbering.
Reference definitions must remain available. The preview shows real adjacent
items and their displayed numbering rather than an isolated unrelated fragment.

Acceptance requires domain and actual desktop evidence for native/Markdown
sources, ordered/unordered/nested lists, first/middle/last placement, source
formatting and code/media/references, move/copy, preview/cancellation, stale/manual
draft refusal, exact undo/redo, restart and compact EN/ZH presentation. Original
cross-format and same-file dragging and attachment ownership remain regression
requirements. Cross-window dragging and the full three-layer program stay open.

## Implementation and boundaries

`markdownTransferDestinations` adds list-item destinations without changing
`markdownTransferPassages`, which still owns complete top-level source ranges.
The existing picker and canvas pointer path carry both the list and item offsets
through the original request. Reference repair maps both offsets before insertion.
`markdown-list-transfer` preserves untouched bytes and validates the final tree
against the original after removing only the inserted items. Unsafe structures
fail before the journal can write. A source list with a standalone block identity
remains nested as one passage, preserving what that identity addresses.

The helper handles ordered, unordered, nested, quoted, inline-nested and checkbox
destinations. Item continuations retain technical content, reference definitions,
local media and source line endings. Context excerpts use actual adjacent items
and their displayed ordinals; their indentation is disposable preview data.
The original file writers, resource owners, version guards, transfer journal,
manual-draft protection and exact undo remain authoritative. Same-file text
dragging continues through the original CodeMirror transaction.

This does not allow destructive removal of arbitrary nested source fragments.
Cross-file Markdown selections still expand to complete top-level blocks and
require review when expanded. Cross-window dragging and broader Markdown/provider
fidelity remain open.

## Reproduced defect and correction

The first desktop run passed ordinary transfers and direct ordered/nested list
move/copy, exact undo and actual local-image decoding. It then reproduced a false
following-context ordinal: a nested item that should display 9 rendered as 1.
The retained browser probe proves that the original BlockNote importer lost its
`start` property when nested-list normalization wrapped the parent item in a DIV.

The existing `@blocknote/core` patch now reads the list start from the enclosing
OL and uses the normalized item's own sibling position. Only the first item
inherits that start. This fixes the maintained parser itself; there is no separate
replacement parser or serializer. The regression covers nested first and later
parents, independent context starts, quoted nested numbering and zero-based lists.
The failed desktop/probe runs remain in `list-transfers-desktop-01.log` and
`list-transfers-converter-01.log` with their private evidence.

A subsequent mounted-preview probe catches a separate rendering defect:
zero-based lists parse correctly, but the original indexing plugin uses a truthy
fallback and displays 1, 2 instead of 0, 1. `list-transfers-converter-03.log`
retains that failure. The correction distinguishes an absent start from zero in
the same original indexing plugin. Final build 03 changes only the editor Client
bundle and source map from build 02. Its strengthened complete canvas journey
passes actual 0/1/2 context, copy, exact-file undo and the existing list workflows.
The final mounted browser and broader regression batch passes as recorded below.

## Qualification

All 577 build-02 editor domain cases pass in
`.artifacts/list-transfers-domain-05.log`. These include list destination and
source-boundary checks, before/middle/last placement, quote/tab/inline nesting,
code/media/definitions, stable whole-list identities, mapping positions through
link repair, and original Host interruption/restart/exact undo. Their owned domain
source is unchanged by the final upstream zero-index display correction.

All six initial maintained-converter browser cases pass on build 02 in
`list-transfers-converter-02.log`, including the reproduced numbering defect.
Build 02 passes the expanded actual Linux canvas journey in
`list-transfers-desktop-02.log`: ordered first/middle/last, nested before/after,
checkbox copy, native and Markdown sources, local-image decoding, keyboard
placement, truthful adjacent ordinals, stale-preview refusal, exact undo/redo,
manual drafts, read-only/Escape refusal, module/app restart and Chinese/light
620-pixel review. Three screenshots were inspected: context, live local media
and the compact Chinese review. This is scoped workflow evidence, not complete
writing-product or cross-platform acceptance.

All twelve build-02 desktop regressions pass in `list-transfers-regression-01.log`:
both reviewed cross-format transfer journeys, native transfer recovery, native
dragging, source panes, same-file source dragging, retained editing attachments,
both Markdown clipboard journeys, cross-format reuse, Markdown embeds and the
built-in editor's original tools/settings/external-configuration workflow.

Final build 03 passes all fourteen cases in `list-transfers-regression-02.log`:
the strengthened canvas journey, both reviewed transfer journeys, native dragging,
both Markdown clipboard journeys, cross-format reuse, Markdown embeds and all six
converter browser cases. The numbering test now mounts the original preview
editor and checks displayed indices as well as parsed properties. The actual
desktop journey independently verifies 0/1/2 context and exact copy/undo.

Renderer and Host types, final strengthened-scenario types, 2,676 locale messages,
original Harness/shell/API/Slot integrity and Slot tests pass. Earlier types and
original-gate results retain their build-02 boundary; only the upstream display
patch and its lock hash changed before build 03. Three final-build screenshots
were inspected: zero-based context, actual nested-list media and Chinese/light
compact review. `.artifacts/list-transfers-final-validation.json` records matching
235 scoped product inputs and 826 compiled files, precise test/log boundaries,
all seven terminal private launchers and no remaining owned processes. Failed
runs and private evidence are retained. No model inference, replacement runtime
or daily desktop settings were used.

Cross-window dragging, individual nested Markdown source-fragment transfer,
broader writing/input/platform quality, interoperability, performance, retention,
complete synchronization, publication and collaboration remain open. All forty
program requirements remain present; the three-layer goal stays active and
incomplete.
