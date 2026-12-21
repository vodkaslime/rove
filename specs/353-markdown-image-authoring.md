# Direct Markdown image authoring

Status: implemented and qualified within the boundaries below. The three-layer
program and all forty requirements remain active and incomplete.

## User contract

Local Markdown images expose the same familiar image-details vocabulary as
native images: alternative text, caption and dimensions. Users can edit those
values from the image, resize with pointer or keyboard, reset sizing, and retain
source access and original-image preview. Primary writing, explicit containers,
visual table cells and private suggested Markdown use the same controls and
source transaction planner. Reading mode never edits source.

Changes affect only the selected occurrence, including images using a shared
reference definition. Unchanged details preserve exact syntax; undo restores
exact original bytes. Preserve neighboring prose, BOM/mixed endings, link
wrappers, source/history/autosave and private draft ownership. Stale panes,
changed source, changed definitions, read-only owners and discarded drafts refuse
late application. Pointer movement is transient; release commits one original
history entry, and Escape cancels without a file change.

## Ownership and interchange

Reuse the original media widget/resource leases, maintained Markdown grammar,
source transactions, exact byte history, modal controls and shared locales.
Do not add another editor, importer, storage engine or image cache. Standard image
titles supply captions, matching the existing rich reading conversion. Numeric
dimensions use Obsidian's image-label suffix, such as
`![Description|320](media/image.png "Caption")`; existing Wiki sizing remains
Wiki syntax when its description and caption do not require conversion. Other
Markdown readers retain an ordinary image and may show the size suffix in its
alternative text. Shared definitions and other occurrences are not rewritten.

Verification must cover direct controls, actual pointer and keyboard resizing,
undo/cancellation, exact local saving, private isolation/restart/acceptance,
reference and Wiki images, nested and table images, EN/ZH dark/light and narrow
layouts. Existing media, source, link, portability and attachment regressions
remain required. Do not infer complete multimedia or editor parity from this
increment; remote images, new-file replacement intake and broader platform/input
and interoperability qualification retain their separate open boundaries.

## Implemented behavior

- Image details are available directly on local image widgets and through the
  original Markdown actions. Primary files and private suggestions share one
  form, including localized labels, original dimensions and an original-resource
  preview. Scoped dialog styles prevent discussion controls from changing its
  labels, spacing and buttons.
- Alternative text and caption support multiline values. Width and optional
  height accept whole pixels from 1 through 4096; height requires width. Reset
  clears both dimensions. Ambiguous descriptions that would become a size suffix
  are rejected instead of silently changing their meaning.
- The corner handle previews pointer changes without saving. Release submits one
  original source transaction. Escape, pointer cancellation, changed source,
  changed selection, disposal and read-only state cancel unfinished gestures.
  Arrow keys change width by ten pixels; Shift plus arrow changes one pixel.
  Explicit height scales proportionally. The replacement handle retains keyboard
  focus after a successful source update.
- Shared references change only at the selected occurrence. Their definitions
  and peers are retained. Wiki sizing stays Wiki where possible; edits requiring
  a descriptive label or caption convert only that occurrence. Nested list/quote
  and visual table contexts retain their enclosing source and neighboring cells.
- Original source transactions own exact-byte undo, BOM/mixed line endings and
  autosave preferences. Private edits remain in the original durable draft until
  posting and acceptance. Existing media leases, original-image preview, source
  access, reading conversion and resource indexing remain the owners.

## Qualification boundaries

The final logic run adds occurrence-specific reading/copy conversion to the
existing cases. Native conversion retains descriptions, captions and width;
explicit Markdown height is not a native-schema round-trip guarantee.

Retained failed desktop runs exposed fixture assumptions and a real presentation
inconsistency. Run 80 placed the private caret inside its first image, where live
source correctly replaced that preview; its original multiline fixture also
assumed the image's immediate parent owned every action. Run 81 corrected those
assumptions but found a wrongly rooted descendant filter in the additional legacy
embed regression. Run 82 reached that regression's offscreen playback checks:
directly assigning scrollTop competed with retained reading geometry. Its next
fixture uses actual mouse-wheel input and keeps the original player identity,
continued playback, disposal and exact-source assertions. Visual inspection also
led to scoped image-dialog styles for both owners. Failed logs remain retained.

The legacy embed fixture writes to `document-markdown-embeds-desktop`, which the
run-81 preservation list initially omitted. That run overwrote the fixed image
screenshot and failure diagnostics. They are captured separately in
`.artifacts/image-authoring-legacy-embeds-run81`; do not cite the current fixed
directory as its original historical screenshot evidence. Historical logs and
immutable qualification records remain intact. Subsequent runs preserve the
correct directory. `.artifacts/image-authoring-evidence-boundary.json` records
this evidence limitation explicitly.

## Recorded result

The immutable record is `.artifacts/image-authoring-progress.json`, produced by
`.artifacts/qualify-image-authoring.py`. Final build 55 retains all 639 captured
inputs and 920 matching compiled outputs. The 76 affected logic cases pass,
including exact source/history, stale-owner refusal, autosave preferences and
occurrence-specific rich reading/copy conversion. Ten engineering checks pass on
build 51; subsequent production changes are confined to dialog CSS, and final
fixture types pass after build 55.

Eight distinct Linux desktop workflows have scoped passing evidence. Run 80 on
build 51 passes container insertion, primary image authoring, primary/private
native table-file intake and split media. Runs 81/82 retain their corrections and
three passing workflows each. Run 83 on final build 55 passes all four selected
workflows: primary image authoring, private image authoring, multiline embeds and
the original media/lifecycle regression. The two new journeys include real
pointer movement, keyboard focus, cancellation, original undo/redo, source mode,
reference/Wiki/nested/table images, local saving, app restart, private isolation
and acceptance, and EN/ZH dark/light presentation. Both close and apply controls
remain in the 520px viewport. Recorded form fonts, colors, spacing and control
styles are identical across primary and private owners.

Four final screenshots were inspected. Two final document files were independently
compared byte-for-byte with their accepted results; both PNGs retain their original
dimensions, pixels and valid checksums. All captured inputs, compiled outputs and
prior immutable records match; no owned desktop-test processes remain. The legacy
fixed-directory screenshot exception above is not hidden by those checks.

This completes the scoped direct-image-authoring increment, not the complete
multimedia requirement. New-file replacement, remote images, advanced composition,
wider interoperability and platform/input/accessibility/sustained-use acceptance
remain open. Explicit source height is not guaranteed through native conversion.
