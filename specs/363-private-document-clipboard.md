# Portable clipboard from private document suggestions

Status: implemented with scoped Linux desktop qualification. The full three-layer
program remains active and incomplete.

## User contract

A native private block suggestion uses the same maintained selection serializer,
original resource leases, authorized desktop clipboard completion and operation
lifetime as primary writing. Copying supported prose, formatting, nested lists,
tables and images makes them usable in independent applications without publishing
the suggestion or modifying the source document. Internal native clipboard keeps
the original managed resources and metadata. Select All includes trailing media.

Cut prepares the complete clipboard before deleting anything. Missing resources,
failed completion, a newer OS clipboard, changed private content, replaced or
discarded drafts, hidden views and withdrawn editing permission leave private
content intact. Successful cut uses the private editor's original undo/redo and
durable recovery; the source file remains unchanged until reviewed acceptance.

Preparation, completion and failure feedback appears with the private writing
surface and remains visible when a long suggestion is scrolled. Copy/cut dismisses
the maintained floating formatting toolbar without collapsing the selection.
Primary and private feedback use the original single clipboard operation owner,
with explicit origin routing. Each mounted private draft has its own ephemeral
feedback identity, so an old completion is not shown in a replacement composer.
No new queue, store, runtime, clipboard
transport or permissions are introduced. Existing plain text/code handling and
the original primary-document behavior remain intact.

## Acceptance

Use actual private editor keyboard copy/cut, installed independent Chrome and
Writer paste, decoded pixels and exact retained media. Verify internal paste,
complete undo/redo, delayed/failed completion, newer independent copies, changed
and replaced private drafts, hiding/reopening, restart, original source isolation
and narrow EN/ZH presentation. Preserve previous evidence and the original
primary clipboard, native rich suggestions and browser image intake regressions.

This scope covers native rich block suggestions. Markdown source copy, published
read-only discussion previews, additional producer/consumer formats and platform
coverage retain their own implementation and qualification boundaries.

## Qualification history

The prior turn completed spec 362 and its immutable verification record. That is
verified progress, not full editor completion. Build 97 is the baseline for this
increment. Private suggestions have the incoming rich clipboard handler but
lack the original outgoing resource owner and complete Select All handling.

- Run 129 fails fixture setup: hovering the whole nested parent selects a child
  block's menu. The corrected fixture hovers the parent's own text.
- Run 130's diagnostic cleanup uses an unavailable synchronous Electron clipboard
  API and masks the underlying assertion. The corrected fixture uses the same
  asynchronous native clipboard API as existing tests.
- Run 131 reaches the intended baseline failure: no private clipboard feedback.
  Its retained actual OS HTML contains one image with inaccessible managed URLs,
  no embedded image bytes, and no trailing image. The original source stays intact.
- Build 98 / run 132 passes the complete private Chrome/Writer, internal paste,
  delayed/failed/changed/replaced/hidden-draft cut, undo/redo, source isolation,
  restart and independent reopening journey. Gate 67 exposes one inferred callback
  type mismatch; an explicit boolean callback type resolves it. The other nine
  checks pass. Build 99 incorporates that type fix and a stronger missing-file
  case, before the final presentation repair.
- Screenshot inspection of run 132 shows clipboard failure text covered by the
  selection toolbar and sometimes below the visible panel. The original toolbar
  now dismisses on copy/cut while the temporary contextual feedback stays visible.
  The final fixture requires feedback in the viewport and clicks its actual
  Dismiss control in both English/dark and Chinese/light layouts.

- Build 100 / run 133 passes the strengthened private workflow, primary outgoing
  clipboard and three browser-intake cases. Native private browser-intake copy
  fails because the following paste observes three images instead of six. The
  test's plain-text completion predicate also matches the previous browser copy.
  Gate 68 passes all ten checks; this does not override the desktop failure.
- Diagnostic run 134 passes all four browser-intake cases without changing the
  product. Its retained event/clipboard evidence shows internal block MIME and
  the complete media selection. The final fixture waits for the actual copied
  status instead of treating pre-existing identical plain text as completion.
  A separate strengthened private workflow deliberately holds the original
  completion handler and verifies internal paste and exact undo while portable
  external HTML is still preparing.
- Run 135 passes all seven workflows: primary/private outgoing clipboard, all
  four browser-intake surfaces and original rich block suggestions. Final fixture
  types and 38 clipboard/Host/private-draft cases pass. Independent inspection
  verifies unchanged source bytes, exact PNGs in saved browser HTML and Writer
  content, reopening after the original source exits, and readable/dismissible
  EN/dark and narrow ZH/light feedback.
- The build/source comparison finds a final feedback-border CSS change made
  after build 100. Those runs qualify the preceding styling, not that unbuilt
  edit. Build 101 captures the current 674 inputs and 928 compiled outputs;
  final desktop qualification uses this build.

- Build 101 / run 136 passes all six final-build workflows: primary/private
  outgoing clipboard and four native/Markdown browser-intake contexts. All 674
  captured inputs and 928 outputs match the current files. The original rich
  block-suggestion regression retains its preceding-build run 135 boundary.
  Final desktop checks cover real Chrome/Writer paste, preparing-state internal
  paste, missing-file failure/retry, cut preservation, undo/redo, restart, source
  isolation and actually clicking Dismiss in both layouts.
- Independent final-build inspection verifies exact source bytes, both browser
  images, two Writer image occurrences sharing one original PNG, decoded pixels
  and reopening after the donor exits and its image is removed. An initial ad hoc
  pixel assertion assumed RGBA while the original PNG is RGB; explicit conversion
  verifies the same bytes without changing any product or test. Three final-build
  screenshots were inspected. The record `.artifacts/private-clipboard-progress.json`
  retains exact evidence hashes and 28 unchanged preceding records.

This completes the scoped native private-clipboard increment. Other platforms,
producer/consumer formats, published read-only previews, broader writing quality
and the complete three-layer program remain open. Earlier failed evidence is
retained, including the copy-completion fixture race and unbuilt-style boundary.
