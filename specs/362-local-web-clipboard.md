# Local images from rich browser clipboard content

Status: scoped implementation and Linux qualification complete. The complete
three-layer editor program and its forty requirements remain active.

## User contract

Pasting browser HTML retains its supported prose, formatting, links, tables and
images. Direct HTTP(S) images become ordinary locally owned attachments through
the original anonymous Host transport. Embedded images retain their existing
decoder; temporary local images retain the original desktop clipboard admission.
Native documents and Markdown, including their private suggested edits, share
these paths. Plain-text paste, code context and explicit editor MIME priorities
remain available. Reading or reopening a document does not start downloads.

Within a paste, repeated image URLs share a download. Native preparation admits
at most 64 MiB of decoded remote image files and 32 distinct web images; embedded
and local clipboard images retain their original limits. Markdown additionally
keeps the original 64 MiB aggregate transfer limit. Original per-image decoder,
size, timeout, redirect and network policies remain authoritative. No
renderer fetch, ambient cookies/authorization, new store, runtime or persistent
queue is introduced.

Native paste inserts content immediately and resolves exact image occurrences
through the original upload owner and durable receipts. Table images retain
inline positions, marks and neighboring text. A failed download retains its
authored URL for the original image-details download/replacement controls. A
failed durable import retains the existing retry and restart path. One paste is
one original undoable edit, including asynchronously imported images.

Markdown prepares the fragment through the existing import/conversion owner and
then inserts it once. Failure keeps the original source and reports a localized
error; pasting again retries. A changed document, selection, private draft or
withdrawn editor rejects late publication. Successful private content remains
isolated until reviewed acceptance and uses the original durable draft recovery.

Two defects found while qualifying this intake path are fixed at their shared
owners. Native inline table images now serialize with the maintained inline type
and all original properties, while retaining a normal image for independent HTML
consumers. Internal copy/paste therefore retains linked images, captions, sizes
and adjacent styled text. External resource staging rebuilds that wrapper from
the staged image, preventing a stale original URL from overriding its receipt.
The original native paste handler owns the complete insertion; no extra native
parse/serialize workaround remains.

Markdown conversion no longer treats serializer padding for a long image URL as
an authored column-width ratio. Tables without explicit widths use equal columns;
complete explicit widths retain their proportions. This applies to the original
clipboard, conversion and export owners, without rewriting existing Markdown.

## Acceptance

Use a real independent Chrome donor and its actual Copy command, with HTTP images
served through an explicit local proxy. Exercise native/Markdown primary/private
surfaces, repeated images, mixed embedded/web media, inline table content, download
failure, retry, exact local bytes/pixels, complete undo/redo, offline app restart,
private source isolation/acceptance and EN/ZH layouts. Retain original native and
Markdown clipboard, table intake, attachment recovery and private editing flows.

## Qualification history

- Build 95 / desktop run 121 exposed native table images lost in the maintained
  parser's intermediate serialization. Both Markdown journeys passed.
- Build 96 / run 122 passed three journeys; the private-native failure was a
  fixture counting lazy-loaded image elements before scrolling. Run 123 corrects
  that assertion and passes all four journeys, including a delayed private
  Markdown paste refused after the user continued typing.
- Screenshot inspection exposed image URL lengths producing unusably narrow
  Markdown columns. A separate native-clipboard reproduction exposed missing
  inline-image type metadata. Reproduction 01 initially also assumed top-level
  pasted blocks; reproduction 02 traverses nested content and confirms actual
  image loss. Reproduction 03 passes after preserving the maintained span type.
- Run 124's original private desktop passes all eight regressions on build 96.
  Its outer command exits 143 before restoring fixed evidence folders. The
  original private result and log confirm completion; the folders were then
  restored and every prior digest checked. The recovered result distinguishes
  launcher exit from test exit. These regressions precede the final serializer
  and width repairs.

Final-build qualification is recorded below. Earlier failed logs and screenshots
are retained; no historical results are rewritten.

## Recorded final-source evidence

Build 97 contains 672 captured inputs and 928 compiled outputs. After the build,
only the private regression runner's evidence-preservation list changed, adding
the original outgoing clipboard folder; product source and compiled outputs did
not change. The verification record captures that test-tool exception explicitly.

| Evidence | Scope |
| --- | --- |
| `.artifacts/continuous-presentation-build-97.log`, `continuous-presentation-inputs-97.json`, `continuous-presentation-compiled-97.json` | Successful source build and retained input/output digests |
| `.artifacts/web-clipboard-logic-02.log` | All 61 affected download, attachment, target, table and width cases pass |
| `.artifacts/web-clipboard-conversion-01.log` | All twelve browser conversion cases pass, including native internal clipboard metadata and implicit/equal/explicit table widths |
| `.artifacts/continuous-presentation-desktop-125.log` | All four final-build native/Markdown primary/private journeys pass, including actual native internal Ctrl+C/Ctrl+V, one undo/redo, byte/pixel checks, private stale-paste refusal and offline restart |
| `.artifacts/continuous-presentation-desktop-126.log` | Both actual Chrome/Writer/Calc incoming and Chrome/Writer outgoing workflows pass |
| `.artifacts/continuous-presentation-desktop-127.log` | Both existing Markdown clipboard journeys and both native image clipboard/file-manager-drop journeys pass |
| `.artifacts/continuous-presentation-desktop-128.log` | All four native/Markdown structural suggestion, passage-link clipboard/navigation and authored column-width/export workflows pass |
| `.artifacts/continuous-presentation-gates-66.json` | All ten renderer/scenario type, locale, editor-patch, original Harness, API, Slot and shell checks pass |
| `.artifacts/web-clipboard-reviewed-01/verified-files.json` | Four actual final documents match retained evidence; eight image files match their content-addressed digest and decoded 160 × 80 pixels; eight inspected wide/dark and narrow/Chinese/light screenshots |
| `.artifacts/web-clipboard-progress.json` | All fourteen final-build desktop workflows, 61 logic cases, twelve browser conversions and ten engineering checks are verified; all 928 compiled outputs match, the one test-tool input change is recorded, 27 prior records remain unchanged and no private fixture processes remain |

The actual native desktop uses private fixture profiles and a deterministic HTTP
image server. No inference or daily-profile changes are part of these tests. The
four final source files include the two accepted private suggestions. In those
private journeys, originals remain byte-for-byte unchanged before acceptance.
Media stays readable after the
independent donor exits and the image server becomes unavailable. General
cross-platform acceptance and the complete three-layer goal remain unfinished.

Authenticated image sites, lazy placeholders without an authored image source,
arbitrary HTML/CSS layouts, wider application/platform corpora and interruption
before an image has entered durable attachment storage remain broader work.
General HTML/Markdown file import does not implicitly download remote images.
