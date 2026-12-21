# Image cropping through original editing owners

Status: scoped implementation and Linux desktop qualification complete. The
complete three-layer program remains active and incomplete.

## User contract

Image details offers direct cropping for locally available native and Markdown
images, including private suggestions and inline table images. A maintained
`react-image-crop` selection supports pointer/keyboard input, free/original/fixed
ratios, reset and optional exact pixel coordinates. The selection uses percentages
so changing window size cannot change the original-pixel crop.

Use crop returns a temporary PNG candidate to the existing image form. It does
not upload or change the document. Cancel, Escape and Keep current image preserve
the current image and its metadata. Apply uses the original attachment replacement,
target guards, history, autosave and private-draft recovery. Only the selected
occurrence changes; shared originals and other occurrences remain intact.

The interface explicitly explains that cropping creates a still PNG and retains
the original file. Alternative text, captions and display width remain editable;
an explicit old display height is cleared to preserve the new crop's proportions.
Keep current image restores that height unless the user explicitly edited or reset
it afterward. Cropping the current native image retains its edited display name.
Existing image/history/attachment owners retain the original for undo and recovery.
Remote images use the existing explicit Download image action before cropping;
opening the crop controls does not introduce a network transport or background
download. No new document format, runtime, queue or persistent crop store is used.

## Acceptance

Verify native and Markdown primary/private writing, ordinary and table images,
real pointer/keyboard selection, exact original-pixel dimensions and decoded
colors. Check ratio/reset, narrow-window changes, cancellation before import,
ordinary one-step undo/redo, original and peer-image retention, save/restart,
private source isolation and reviewed acceptance. Existing image-replacement and
table-image regressions must continue to pass. Inspect EN/dark and ZH/light
screenshots and actual retained image files.

PNG output is limited to 8192 pixels per side and 32 megapixels to bound canvas
allocation on the local device. This is a static crop, not animated editing,
rotation, filtering or a general photo editor. Wider decoding/input/platform,
accessibility and complete writing acceptance remain separate work.

## Implementation

The shared `ImageCropPanel` uses unmodified `react-image-crop` 11.1.2 (ISC), pinned
in the editor package and recorded in the third-party notices. Its upstream
stylesheet joins the existing module-owned document stylesheet bundle. Both image
forms retain their own captured occurrence, metadata and upload owners; the crop
panel only returns a temporary file. Canvas encoding uses original image pixels,
not display size or device pixel ratio. Object URLs and temporary canvases are
released through their original component lifetimes. Product strings and crop
handle names have complete English and Simplified Chinese entries.

## Qualification history

- The initial baseline invocation matched no tests; the next encountered an
  ambiguous toolbar/table selector. The corrected baseline reaches the intended
  missing Crop image action on build 101. These logs remain retained.
- All 37 affected crop geometry, image-target and Markdown image-edit cases pass.
  An initial standalone renderer type check used stale runtime declarations;
  the subsequent build supplies the new locale keys.
- Build 102 succeeds. Run 137 encounters the upstream SVG mask as a second image
  in its generic image locator. The fixture now names the actual image. Gate 69
  passes nine checks and exposes optional fixture resource paths; explicit known
  fixture paths resolve that error, and the targeted fixture type check passes.
- Run 138 reaches restart but its English-only module selector fails after the
  workflow switches to Chinese. The outer runner exits 143 while its private
  desktop remains live. The retained Playwright process is explicitly interrupted
  and ends 130; previous evidence is restored and verified. The interruption is
  recorded in `.artifacts/image-crop-run-138-interruption.json`. The fixture now
  uses the naturally restored pane after restart instead of the English helper.
- Run 139 passes all four crop workflows on build 102. Subsequent review fixes
  Keep current image restoring the automatically cleared height, preserving an
  explicit later height edit, and retaining the native display name. Builds 103
  and 104 capture these changes, with stronger desktop assertions.
- Final build 104 / run 140 passes all fourteen workflows: four native/Markdown
  primary/private crop journeys, two native image-detail journeys, two Markdown
  replacement journeys, two native table-image journeys and four web-image
  journeys. Real pointer resize, keyboard movement, ratios/reset, cancellation
  before import, metadata, exact undo/redo, peer retention, actual restart and
  private source isolation/acceptance are exercised. Gate 70 passes all ten
  renderer/fixture, locale, patch, Harness/API, slot and shell checks.
- Independent file inspection verifies four exact saved documents, eight PNG
  crops at the expected dimensions and uniform decoded colors, and unchanged
  original files. Six final-build screenshots are inspected, including both
  private editors in English/dark and all four surfaces in narrow Chinese/light.
  All 680 captured inputs and 930 compiled outputs match build 104. The record
  `.artifacts/image-crop-progress.json` retains evidence hashes and 29 unchanged
  predecessor records; the previous private-clipboard files/screenshots also
  remain unchanged.

This qualifies static cropping through the existing image owners. It does not
qualify animation, rotation/filter tools, every image decoder, screen readers,
other desktop platforms or full Notion/Obsidian parity. General file-import image
localization and complete three-layer writing acceptance remain open.
