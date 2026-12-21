# Consistent native image details

Status: implemented and qualified within the boundaries below. All three layers
and forty program requirements remain active and incomplete.

## User contract

Primary native documents and private block suggestions share image details and
original-image viewing. Descriptions, captions, display names, width and local/URL
replacement use the same controls. Selecting a replacement keeps a temporary
browser preview; Keep current image, Escape and closing do not import an asset.
Apply imports through the existing provider and changes the captured block once,
with original undo, autosave or private draft persistence.

## Ownership

Extract the existing formatting toolbar and image dialog, making primary-only
Agent/extension callbacks optional. Private suggestions retain their own editor,
conversion/archive, original block history and comment draft; they never borrow a
primary block with the same ID.

The original DocumentSession upload operation already imports non-targeted files
for primary detail forms. Extend that path to an explicitly owned private draft.
Validate the draft lineage and editable pane before and after asynchronous
provider/import work. Applying still compares the captured editor block before
upload and before changing its properties. Existing block-bound durable receipts
and recovery remain intact. No additional storage or upload owner is introduced.

The existing upload commit callback performs the complete image edit before
graceful teardown can release its editor. New imports remain refused once stopping
begins; already admitted imports retain the original drain behavior. Private
detail imports continue to reject discarded/replaced drafts and read-only pane
transitions. Existing bound receipts retain their original ownership checks.
The private composer deliberately disables typing during an owned upload. Only
that original upload callback may ignore this transient UI lock, after Session's
late lineage and pane checks; the mounted editor and exact captured block must
still match. Initial Apply, metadata-only edits and primary images continue to
require normal editor editability.

Image dialogs own their interface font and controls, including their close button,
instead of inheriting differing prose or discussion styles. The same dark/light
computed styles are compared in primary and private contexts.

## Acceptance

Verify local candidate pixels, no import before Apply, Keep current image,
cancellation, exact saved original/replacement images, details and width, one-step
undo/redo, private isolation, restart and reviewed acceptance. Exercise URL
replacement in all four native/Markdown primary/private contexts. Retain original
rich-image, structured-suggestion, attachment and image-replacement regressions.
Inspect shared dark and narrow Chinese/light dialogs and verify actual files.
Check localized size refusal with a sparse file selected through the actual file
input, without allocating a large byte buffer or attempting an upload.

## Recorded qualification

The immutable record is `.artifacts/native-image-details-progress.json`, produced
by `.artifacts/qualify-native-image-details.py`. Final build 72 retains all 656
captured inputs and 922 matching compiled outputs. The 84 affected source cases
retain exactly the Session/test inputs qualified before the final dialog fix.
All ten final engineering checks pass, including renderer and fixture types,
complete EN/ZH locales, installed patches, original Harness/API/Slots and shell
integrity.

Desktop run 95 passes all ten workflows on the final build. The two new local
journeys verify actual candidate pixels, unchanged body/draft and no attachment
before Apply, Keep current image, Escape, descriptions/captions/names/width,
single-step undo/redo, restart, private isolation and reviewed acceptance. Actual
file inputs refuse sparse files one byte above 256 MiB in English and Chinese;
the original preview and content remain unchanged, and a later valid selection
clears the error. The four web-image journeys now exercise URL replacement in
both native/Markdown formats and both primary/private owners. Original rich-image,
structured-suggestion and local Markdown replacement workflows also pass.

Six final screenshots were inspected, including matching primary/private dark
dialogs, narrow Chinese/light size errors, private URL intake and independent
offline reading. Actual computed form styles match in both themes. Six final
documents are checked byte-for-byte, twelve PNGs have independently checked
dimensions, pixels, CRCs and content-addressed paths, and two independent offline
HTML packages retain their local images. The oversized fixtures are independently
confirmed sparse. All twenty-one earlier immutable records remain unchanged;
no owned desktop test processes remain.

## Retained failures and limits

Run 91 exposed ambiguous fixture locators; corrected local journeys pass in run
92. Screenshots then exposed inherited private-dialog typography; run 93 qualifies
the shared styles. Subsequent teardown review reproduced a real failure for both
bound and detail-form private uploads during graceful disposal. The original
Session now drains already-admitted work and commits before releasing the editor;
the retained source suite includes successful private recovery for both paths.

Run 94 then exposed the transient private upload lock being mistaken for stale
content in the dialog callback. The final fix only bypasses that temporary lock
for the original private upload callback after Session's late checks. Primary and
metadata-only changes still require ordinary editability. Gate batch 46 also
exposed a missing shared translation key for oversized files. Both locales and
actual picker error paths are qualified on the final build. Build 71 is retained
as an intermediate build without desktop qualification; build 72 narrows the UI
lock exception to private uploads. All failed logs and earlier evidence remain.

This increment does not add cropping, fixed-height native images, advanced
composition, cross-session undo persistence, or durable recovery of an unapplied
browser File. Interrupted non-targeted imports retain the original behavior:
the original document/draft remains unchanged and the import can be retried.
