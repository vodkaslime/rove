# Native table image clipboard and file drops

Status: implemented and qualified for the recorded Linux desktop scope. All forty
requirements and the complete three-layer program remain active and incomplete.

## User contract

Pasting a clipboard image into one native table cell or dropping local image files
at a cell position inserts inline images there in original order. A selected text
range within that cell is replaced; adjacent text, links, cells and table layout
remain intact. One gesture is one original undoable insertion. Primary documents
and private block suggestions use the same interaction; reading surfaces reject
editing. Non-image files and richer clipboard formats retain their original paths.

Inserted placeholders retain unique occurrence identities. The original attachment
upload/import owner records independent durable receipts for images sharing a
table block, so completion order cannot redirect files or overwrite neighboring
images. A late result must not replace a removed, copied or newer occurrence.
Failed durable imports retain their original retry/recovery path. Uploads admitted
before graceful teardown finish through that owner. No new queue, storage,
history, provider, module or runtime is introduced.

## Acceptance

Source cases must exercise single-batch undo/redo, native wire replay/reopen,
selected-text replacement, untouched neighbors, invalid ranges, separate receipts,
out-of-order completion, failed-import restart and stale occurrence refusal.
Actual isolated desktop workflows must exercise system image clipboard and real
file-manager drops in primary/private cells, multiple images, exact files/pixels,
undo/redo, failure/retry, source isolation, restart/acceptance, EN/ZH layouts and
independent offline exports. Retain original ordinary native file intake, Markdown
table intake, native table composition and existing image-authoring regressions.

This does not establish every clipboard producer, automatic localization of
remote HTML images, non-image inline table attachments, cropping, cross-session
undo, arbitrary crash timing, all operating systems or the broader quality scope.

## Implementation and findings

The mounted native editor intercepts image-only file clipboard/drop events inside
a single table cell. Rich clipboard formats and mixed/non-image file gestures
continue through their existing handlers. Each gesture creates inline placeholders
in one original ProseMirror history transaction; each image uses the original
upload service and an independently identified durable import receipt. Receipt
completion preserves neighboring images and cell content, including completion
out of order. Pending images have a localized label and cannot open an original
that has not yet been imported.

The desktop journey exposed a private-editor history defect: synchronizing a
durable receipt replaced all suggestion blocks even when their visible content
was unchanged. The private editor now uses the same incremental replacement
transaction as the primary document owner. No-op receipt changes retain the
original private undo history, caret and mounted nodes. Actual private upload,
one-gesture undo/redo and existing rich-suggestion workflows cover the correction.

Initial fixture corrections are retained in desktop runs 115–119. They include
the native cell paragraph selector, PNG re-encoding by the system clipboard,
canonical table-cell defaults and a link split around a dropped image batch.
The final fixture checks transported image bytes plus independent pixel colors,
canonical undo/redo, every split link's destination and bold style, and its
complete combined text. These corrections do not relax image ordering, file
integrity, source isolation or complete document-content assertions.

Run 118 and source run 02 encountered exhausted `/tmp` inodes. Three hundred old,
inactive test-composition directories were moved to
`.artifacts/retired-test-compositions-20261216/`, retaining their contents and a
manifest. Source reruns 03–04 pass all 109 affected cases. Build 94 and all ten
checks in gates 63 pass; the subsequent test-only split-link assertion also passes
its complete fixture type check.

Desktop run 120 passes all fifteen workflows on build 94: both new primary/private
intake journeys, original native and Markdown file-manager intake, rich private
suggestions, native table composition, image details, menu insertion and pointer/
keyboard resizing. Six final screenshots were inspected, covering both writing
surfaces, narrow Chinese/light recovery and independent offline HTML. Two exact
saved documents and eight original image files match their exported copies.
Private writing space remains visibly constrained; this increment does not claim
to finish discussion layout or general writing usability.

All 928 compiled outputs and 668 of 669 captured inputs match build 94. The only
input change is the split-link test assertion, qualified by the final desktop run
and fixture type check. Previous evidence remains unchanged and no owned private
desktop process remains. The checked record is
`.artifacts/native-cell-image-intake-progress.json`; its verification script is
`.artifacts/qualify-native-cell-image-intake.py`. This is scoped feature acceptance,
not completion of the full three-layer program or Notion/Obsidian parity.
