# Native table image details

Status: scoped implementation and qualification complete. The complete three-layer
program and all forty requirements remain active and incomplete.

## User contract

Images already present in native table cells should be directly editable in
primary documents and private block suggestions. Compact pointer and keyboard
controls open the original image or the same native image details form. Users can
change descriptions, captions and bounded dimensions, reset size, preview local
or explicitly downloaded replacements, cancel before importing and apply one
undoable change. Other cell content, other images and authored links remain intact.

The original native upload, private lineage, autosave, history and resource owners
remain authoritative. A candidate stays temporary until Apply. A failed import
retains the previous image and open form for retry. A changed image or containing
table must not redirect a pending edit to another occurrence. Edits to unrelated
earlier blocks may move the image without invalidating its captured occurrence.
Preview and read-only surfaces do not expose editing controls.

## Existing owners

Adapt the original native image details form to a captured image target. Block
images retain their exact-block comparison and updateBlock transaction. Inline
images capture the original containing block, node and offset within that block;
they resolve that block identity again and update only that node's attributes
through an ordinary ProseMirror step. Exact block and node checks retain the
selected occurrence while allowing an unchanged node view to be recreated.
Both use the existing upload callback, ownership checks and history boundaries.
The original image form is shared at editor scope in primary and private writing.
Inline node views only open it; their temporary upload-lock remounts must not
discard candidates, errors or the ability to retry. Private module-provider
rendering and column/web controls retain their preceding schema scope.

The table schema and imported-image representation introduced in spec 357 remain
unchanged. Presentation shares original file leases and revision subscriptions.
Explicit dimensions are bounded to the same 1–8000 pixel range accepted by table
intake, and static HTML carries an authored height independently of its ordinary
responsive image rule. Controls remain compact and available to keyboard focus.

## Acceptance

Exercise target identity, competing edits, removal, moving positions, untouched
neighbors/links, native wire replay, undo/redo and reopen. Real isolated desktop
journeys must cover primary/private metadata and local/URL replacement, exact
pixel preview, cancellation, import failure/retry, local autosave or private
recovery, restart/acceptance, EN/ZH dark/light layouts and independent offline HTML.
Retain ordinary native image, remote Markdown, table conversion and media regressions.

This increment does not establish complete native table image insertion, pointer
resizing/crop/composition, cross-session undo, every interruption timing or broader
platform, input, accessibility and sustained-use acceptance.

## Qualification findings

Builds 78–82 and desktop runs 100–103 retain the actual failed and successful
iterations. The first source run failed two assertions because ProseMirror node
attributes have a null prototype; the corrected assertions still compare every
attribute. Desktop 100 passed primary writing but its private fixture matched
both the outer and inner table container. Selecting the actual block container
kept the intended user gesture.

Desktop 101 found a product bug: private upload locks recreated inline node views
and discarded a node-owned image form, preventing failure retry. Moving the
existing form to editor scope fixed that lifetime. Desktop 102 then found that
the retained form still held a retired node-view position callback. Resolving the
captured table identity and exact internal offset fixed retry without accepting
changed neighboring content or deleting/replacing the target. A source regression
now explicitly covers unchanged view remounts alongside actual node/block deletion.

On build 82, all 85 affected source cases and ten browser conversion workflows
pass. Desktop 103 passes both complete primary/private table-image workflows,
including failure/retry, one-step undo, reset, URL localization, graceful restart,
private publication/acceptance and independent offline HTML. Eight screenshots
have been inspected: EN/dark candidates, applied images, ZH/light narrow forms and
standalone exports. The private applied-image screenshot contains the two editors
with the suggestion extending below its viewport; pixel/content assertions and
the later interactions verify the actual private result independently.

Desktop 104 completes twelve final-build regressions: native full-block suggestions
with independent-client acceptance, native image details, explicit web intake,
existing remote Markdown images, native table composition, portability and linked
reading websites. Together with desktop 103, all fourteen workflows pass on build
82. Gates 56 passes all ten engineering checks. All 664 captured inputs and 926
compiled outputs match; two exact saved native documents, six PNGs with verified
pixels, identical primary/private dark/light styles and two independently opened
offline exports are verified. Twenty-three earlier immutable records remain
unchanged. No test/build/private-desktop process remains owned by this increment.

The immutable record is `.artifacts/native-table-image-progress.json`, produced
once by `.artifacts/qualify-native-table-images.py 82 103 104 56`. Source cases and
browser conversion run on that same final build in
`.artifacts/native-table-image-logic-04.log` and
`.artifacts/native-table-image-conversion-03.log`. Failed source and desktop runs,
all intermediate builds/gates and inspected screenshot hashes remain retained.
This record qualifies the scope above and does not complete specs 199/200 or
any broader platform, accessibility, sustained-use or full-product parity claim.
