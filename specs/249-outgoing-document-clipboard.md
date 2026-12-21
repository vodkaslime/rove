# Outgoing document clipboard

Status: scoped build-06 Linux outgoing PNG/rich-content acceptance complete.
All twelve affected desktop cases have passing evidence across the build-04
regression, build-05 cut/withdrawal repairs and final build-06 journey below.
The complete clipboard and three-layer editor program remain incomplete.

## Requirement

Complete more of D06/D08 by copying real mixed-content document selections to
independent applications. Supported text, formatting, lists, tables and images
must remain usable without the Rove process or its workspace resource URLs.
Native internal clipboard fidelity and ordinary text/code copy remain intact.
Copy must not change the document. Cut must retain the original content if
clipboard preparation fails, and remain undoable through the original editor.

Use maintained BlockNote selection serialization, the original document resource
and history owners, and the existing authorized desktop clipboard bridge where
native clipboard formats are needed. No replacement editor, runtime, attachment
store or relaxed renderer networking policy is introduced.

## Evidence

Use isolated real Chrome and LibreOffice Writer as clipboard consumers. Copy
through the actual editor keyboard command and paste through each application's
normal command. Inspect native clipboard types, saved recipient content, decoded
image pixels, original asset bytes, undo/redo, failure handling, app/module
lifetime and actual dark/narrow localized screenshots. Internal synthetic
clipboard tests alone cannot establish external interoperability.

This increment does not replace any requirement of the complete three-layer
program in spec 199. Remote-image intake, broader formats/apps/platforms and
other remaining program work stay open.

## Implementation

- The existing BlockNote selection serializer supplies internal HTML, external
  HTML and plain text. A mounted extension handles selections containing local
  resource URLs; ordinary text and code copy retain the original handler.
- Local images/files are read through the original document resource leases.
  External HTML uses self-contained data URLs. Internal `blocknote/html` retains
  the original managed URLs and block structure. Copy does not edit the source.
- The original document operation lifetime owns preparation and feedback. The
  footer reports preparation/completion; unavailable resources produce a compact
  translated error. A replacement copy supersedes earlier feedback. Resource
  leases are released, and view unmount aborts pending preparation.
- The existing authorized desktop bridge completes the current OS clipboard.
  A per-copy marker and final re-read prevent an older preparation from replacing
  an observed newer copy. All original native MIME data is retained, including
  Chromium's custom-data container used for internal BlockNote paste. Payload
  preparation counts every repeated reference before data-URL expansion, and
  the full native write also has a 64 MiB bound. There is no new
  clipboard store, filesystem permission or alternative runtime.
- Cut waits for successful clipboard completion. The editor must still be
  editable, belong to the same live document and contain the captured document
  before its selected range can be deleted. A changed document or failed asset
  read leaves the original content intact. A hidden or detached canvas also
  refuses a delayed cut, including the interval before module disposal starts.
  The original selection bookmark and `deleteSelection` preserve rectangular
  cell semantics. Successful cut has one undo boundary.
- The tracked Core patch retains the maintained conversion algorithms while
  using inert documents for image/external HTML serialization and an inert
  template for HTML-to-Markdown parsing. Creating temporary export DOM no longer
  attempts to load internal image URLs. Renderer policy remains unchanged.

## Evidence and failures

All desktop work uses disposable profiles/workspaces and a private desktop,
without model inference or daily-profile/frozen-release changes.

- Baseline 01 fails selection setup: BlockNote's first Select All is scoped to
  the current block. Baseline 02 uses real document-range keyboard selection and
  reproduces the product failure: Chrome and Writer receive text/list/table data
  but image dimensions are zero. Native HTML contains an inaccessible
  `rove-asset:` URL. The baseline artifacts remain archived.
- Build 01 and renderer-types-01 expose a missing closing brace in
  `DocumentSession.prepareClipboard`. Build 02 and renderer-types-02 pass after
  the syntax correction. Desktop-01 then verifies actual image dimensions and
  bytes in both consumers but fails on two CSP errors from temporary export DOM.
- Build 03 adds inert serialization. Desktop-02 fails before execution because
  the fixture imports `fflate` from the root instead of its owning editor package.
  Desktop-03 passes original image bytes, external formatting, internal managed
  URLs, cut/undo/redo and failed-cut preservation, then exposes the private X11
  clipboard ownership boundary after the donor exits.
- Desktop-04 passes the expanded build-03 journey. It also delays the original
  authorized completion handler to verify that a cut does not delete content
  edited while it was pending, and that a subsequent real Chrome copy is not
  overwritten. Saved recipient HTML and ODT reopen with images after donor exit;
  Rove restarts with the pasted document and exact original attachment intact.
  Dark and actual 520px Chinese/light screenshots are inspected. The split-pane
  screenshot exposes a wrapping clipboard footer status, corrected in build 04.
- `.artifacts/outgoing-clipboard-regressions-01.log`: all eleven existing
  build-04 desktop regressions pass. The expanded outgoing journey exposes a
  real late cut after module navigation/disable: the retained canvas can still
  be editable before its asynchronous original disposer runs. Its source file
  and remounted view become empty. Build 05 refuses cuts from hidden/detached
  canvases and uses the maintained selection bookmark/deletion semantics for
  rectangular cells. The fixture now verifies both cases explicitly.
- `.artifacts/outgoing-clipboard-regressions-02.log`: all five final build-05
  cases pass: the expanded outgoing journey and all four ordinary writing
  journeys. The outgoing journey verifies module withdrawal/re-enable without
  deleted source content, a real rectangular two-cell cut that retains the
  other seven cells, one-step undo with the original attachment hyperlink,
  donor/app restart and Chinese/light status/error geometry. Screenshots of the
  260px split pane and 520px maximized pane are inspected. The footer no longer
  wraps; wider narrow-pane toolbar/presentation requirements remain open.
- Build 06 adds pre-expansion accounting for repeated references. Its fixture
  selects 64 links to one actual 1 MiB local attachment and expects failure
  before native completion, with the original document unchanged. This closes
  a source-review gap in the previous unique-resource-only preparation bound.
  Desktop-05 initially joined adjacent identical hyperlink marks, so the
  maintained serializer correctly emitted one link rather than 64. Desktop-06
  separates the links with ordinary text to exercise repeated expansion.
- `.artifacts/outgoing-clipboard-desktop-06.log`: the complete final build-06
  journey passes, including the repeated-file case, both consumers, exact image
  bytes, internal paste, cut/undo/redo, live-edit/newer-copy protection, module
  withdrawal, rectangular cells and app restart. Final dark and Chinese/light
  narrow screenshots were inspected. Build 06 changes only preparation size
  accounting after the five passing build-05 cases; the other eleven affected
  cases retain their earlier passing evidence, not a claimed all-in-one final
  build run.
- `.artifacts/outgoing-clipboard-tests-01.log` and `-02.log`: all 334 editor tests pass,
  including original-document feedback ownership, newer-request precedence,
  shutdown drainage and rejection of newly admitted work after stopping.
- `.artifacts/outgoing-clipboard-native-tests-01.log`: all four native tests
  pass, including custom MIME byte preservation, stale-copy refusal, changed
  clipboard recheck, total payload bounds, native write failure and prior intake.
- Renderer-types-06, Host-types-01 and scenario-types-06 pass. Original
  Harness/shell integrity, locale verification, API/Slots freshness and all
  three Slot tests pass; their output is recorded in the session.

The actual PNG is 160 by 80 pixels. The independent Chrome HTML data URL and
the image extracted from Writer's ODT both match the original PNG bytes, not
just an image count. The receiving document retains bold/italic/link markup,
nested lists and a table. Internal paste retains the managed URL, caption,
alternative text and width. The source document and attachment remain unchanged
by copy, and all edited documents use ordinary local autosave.

## Remaining limits

- Enrichment is asynchronous. Before the completion status, the synchronous
  clipboard contains the original maintained formats; an immediate external
  paste can precede asset preparation. Preparation failure does not claim a
  portable image copy. Larger-transfer latency remains unqualified.
- Plain text remains the maintained Markdown alternative and can contain
  internal attachment links. This is not portable Markdown media transfer.
- The private X11 fixture has no clipboard manager: a new paste after the owning
  process exits may find an empty OS clipboard. Already received/saved HTML and
  ODT are independent of Rove; this does not claim OS clipboard persistence.
- A native read/check/write is not an OS-wide atomic compare-and-swap. The checks
  cover observed newer copies; no global exclusion over unrelated applications
  is claimed. Native completion already admitted to the bridge can finish while
  a view is being removed, but stopped/changed editors must never finish its cut.
- The accepted external corpus covers native rich text, nesting, a simple table
  and a PNG. Arbitrary formats, videos/PDFs/custom blocks in external applications,
  direct Markdown media clipboard, cross-workspace internal transfers, remote
  image ownership, OS file-manager drag/drop and other platforms remain open.

All three editor layers retain their full scope, including library relocation,
retention, broader quality, module discovery, publication, synchronization and
collaboration. This scoped clipboard increment does not complete spec 199.
