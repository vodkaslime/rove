# Transfer individual Markdown list items

Date: 2026-12-14. Status: scoped Linux acceptance complete; full program incomplete.

Continue D03/D05/D06 of the full editor program. Selecting one or more Markdown
list items must transfer those items and their nested contents, without requiring
the user to move an entire top-level list. Partial text selections expand to the
smallest enclosing complete items and receive the existing review. Whole-document
selection continues to exclude document properties. Same-file text dragging keeps
its original exact-text semantics.

The original Host derives and validates destructive source bounds. Preserve
untouched source bytes, retained container identities, technical/media content,
shared reference definitions, attachments and repaired backlinks. Definitions
inside moved items must remain usable by the source document. Outdent extracted
content through the maintained parser's positions; do not serialize the original
file or introduce a new file writer. The existing transfer journal owns publish,
source removal, interrupted recovery and exact-file undo/redo.

Acceptance covers single/adjacent/parent/nested items, ordered/unordered/quoted/
inline-nested lists, complete identities, shared definitions, mixed newlines and
metadata, Markdown/native destinations, real media and actual pointer/review
workflows. Cancellation, stale/manual-draft refusal, exact undo, module/app
restart, keyboard selection and compact EN/ZH presentation remain required.
Cross-window dragging and all remaining three-layer requirements stay open.

## Implementation

`markdown-source-transfer` derives the smallest enclosing complete item range
from the original Markdown tree. Parent items include their children; adjacent
items remain adjacent. Whole-list identities stay with retained siblings and move
only when their complete list moves. The original Host independently validates
the saved source range. Same-file selection drops keep exact-text semantics.

The shared indentation helper outdents only the extracted content. Source removal
uses original slices and checks the remaining structure and reference bindings.
Definitions inside a moved item remain available to surviving source references,
including when an entire top-level list or quote moves. Existing raw metadata,
line endings, external-link offset mapping, resources, journal recovery and exact
undo remain under their original owners. No new writer or RPC shape is added.

## Reproduced defects

The retained converter failures reproduce leading list headings flattened to
ordinary text, lost empty parent lists, checkbox continuation indentation, and
complex item children detached during HTML normalization. The maintained
BlockNote patch parses the complete item body with its existing parser, preserves
non-paragraph first blocks, keeps empty parents and avoids splitting complex item
bodies. Rove's existing nested-quote restoration also keeps the enclosing item.
These are corrections in the existing import path, not a replacement parser.

`list-sources-domain-05.log` independently reproduces a source image resolving to
the wrong definition after an entire top-level container moves. Descendant
definitions are now retained and normalized through the same source-removal
helper. All surviving references are rechecked before the transfer journal can
publish files. Earlier failures remain evidence; they are not successful checks.

## Qualification

All 587 editor domain cases pass in `list-sources-domain-07.log`, including the
final owned source-removal implementation, actual Host interruption/resume and
exact-file undo/redo. That run precedes the final renderer-only quote restoration
and upstream parser corrections; those are covered by all eight passing browser
cases in `list-sources-converter-08.log`. The browser corpus includes leading
headings, quotes and code, empty parents, checkbox children, continuation versus
separate paragraphs, complex before/after content, existing numbering, columns,
technical content, identities and resource lifecycle.

Build 01 passes the complete expanded Linux canvas journey in
`list-sources-desktop-05.log`: individual nested move/copy to both Markdown and
native destinations, actual source/destination image decoding, retained list
identities and source definitions, repaired backlinks, partial-selection review,
cancel/stale/manual-draft/read-only refusal, exact-file undo/redo, module and
application restart, and Chinese/light 620-pixel review. Three screenshots from
that passing run are inspected: both destination formats with actual media and
the compact Chinese partial-selection review.

Desktop runs 01–04 retain fixture failures: visual-line End selected only part
of a wrapped resource definition; programmatic mode selection retained focus in
the other pane; a native gutter click was intercepted by the original block menu;
and restoring the test's pane arrangement ignored native-companion navigation.
The fixture now Shift-selects the complete passage, checks its actual selected
text, activates source panes through real pointer input and restores the existing
layout through its intended navigation. No product assertion was weakened and
no product change followed build 01.

The screenshots also show an existing writing-quality gap: reference definitions
remain exposed in Live Markdown. Native documents render the moved content
cleanly, but this scoped transfer acceptance does not establish presentation
parity or complete Notion/Obsidian usability.

All fourteen build-01 desktop regressions pass in
`list-sources-regression-01.log`: both reviewed cross-format transfer journeys,
real Chrome/Writer/Calc intake, cross-format reuse, original transfer recovery,
native dragging, editing attachment retention, original built-in tools/settings/
external configuration, both Markdown clipboard journeys, Markdown references,
formulas/diagrams, source panes and same-file selection dragging.

Renderer/Host and final scenario types pass. Original gates verify 2,676 EN/ZH
messages, 5,099 Harness files, shell integration, API and 73 Slot contracts, plus
three Slot tests. The type/gate records precede the final upstream-only complex
list patch; their owned source is unchanged, and the final converter/build and
all desktop checks use that patch. Final scenario typing follows the last fixture
adjustment. `.artifacts/list-sources-final-validation.json` records matching 237
scoped product inputs and 830 compiled files, exact test/log boundaries, the
inspected screenshots, all terminal private launchers and no owned processes.
No model inference, replacement runtime or daily desktop configuration was used.

Cross-window dragging, Live Markdown presentation, wider writing/input/platform
quality, interoperability, performance, complete retention, synchronization,
publication and collaboration remain open. All forty program requirements remain
intact; the full three-layer goal is active and incomplete.
