# Linked document bundles

Status: accepted within the recorded Linux scope; the complete three-layer editor
program remains open.

## Required behavior

Export a native or Markdown note together with its recursively linked local
documents and attachments. Show the actual inclusion list before downloading.
Cycles and shared resources are deduplicated. Missing or ambiguous local note
targets and missing/corrupt local resources refuse an incomplete export.
Remote URLs are retained without fetching. Raw HTML, frontmatter paths and opaque
provider references are not interpreted as authored document links.

Preserve native block data, metadata and fallback snapshots, and exact Markdown
source except necessary destination-token edits on import. Import creates new
native identities, preserves block/section anchors, rewrites intra-bundle links
and managed resource paths, and publishes into a new folder inside the configured
library. Existing files are never replaced. Interrupted imports retain the
verified source package and an explicit resumable operation through the original
document/filesystem owners.

Use the original archive bounds (64 MiB expanded, 2048 entries), with at most
256 documents. Validate paths, manifest membership, source identities, document
limits and attachment digests before publication. Reuse original attachment
uploads, guarded filesystem writes, policy and module disposal. No separate
runtime, settings store or implicit source save is introduced.

## Acceptance

- Export and import a cyclic mixed native/Markdown collection into a different
  workspace; navigate document, heading and block links and display local media.
- Preserve exact Markdown bytes outside rewritten destinations, native opaque
  block data, metadata and local binary bytes; source workspaces remain unchanged.
- Handle duplicate imports, conflicting destinations, malformed archives,
  stale sources/resources, cancellation and original module/app lifetime.
- Keep partial publication recoverable after interruption without replacing
  externally changed files.
- Inspect English/dark and Chinese/light narrow presentation, actual downloaded
  archives and destination files. Record domain, desktop, type and original
  integration gate evidence and process ownership before claiming acceptance.

## Implementation

`shared/document-bundle.ts` owns bounded collection, exact original-format
archives, checksummed membership and semantic relocation. Cycles and shared assets
are collected once. Native authored links use the existing semantic rewriter;
Markdown destination tokens use the existing source-preserving parser. Native
block IDs, opaque provider data, metadata and historical snapshots are retained.
Explicit canonical resource values inside saved data are relocated; arbitrary
provider strings are not guessed to be links.

`client/document-bundle-run.ts` captures the live root, saved linked records,
resolved link targets and original resource leases. Source and resource checks
repeat before download. No root or dependency is implicitly saved. Both original
export dialogs offer **Linked documents**; the existing import dialog recognizes
the bundle and lists durable interrupted imports.

`host/document-bundles.ts` uses the original upload provider and filesystem/policy
owner. A verified source archive and journal precede publication. A new folder is
reserved exclusively and its identity checked during publication. If reservation
checkpointing failed, recovery preserves the unowned folder and allocates another.
Resources precede notes; the root is published last. Resume verifies already
published bytes and never replaces changed files. Pending records make the
original attachment cleanup inventory incomplete. Opening the imported root is a
separate navigation step, so a view-capacity failure cannot cause a second import.

## Verification and boundaries

- Build-02 domain source: all 447 editor domain tests pass in
  `.artifacts/linked-bundles-domain-04.log`. Later bundle-only guards and the new
  Client/Host interruption cases have focused final-source evidence: all nine
  cases pass in `.artifacts/linked-bundles-focused-07.log`.
- The focused cases verify exact BOM/CRLF and binary preservation, cyclic
  collection, remapped identities/anchors, opaque provider data, malformed
  membership/digests, changed sources, cancellation, leases, disposal, policies,
  symlinks, repeated imports, external-write conflicts, reservation-checkpoint
  failure and an actually killed Host followed by disk-based continuation.
- Build 03 passes the full mixed-format desktop migration journey in
  `.artifacts/linked-bundles-desktop-03.log`, and all four affected desktop
  regressions in `.artifacts/linked-bundles-desktop-04.log`: attachment cleanup,
  cross-format reuse, native portability and Markdown export.
- Build 04 adds the reservation-checkpoint safeguard, import error refresh and
  malformed-entry diagnostics. Its strengthened desktop journey also exercises
  the actual **Resume import** control after restarting with a durable partial
  operation. All three final-build journeys pass in
  `.artifacts/linked-bundles-desktop-05.log`: the complete bundle journey, native
  portability and attachment cleanup. Together with build 03, all five unique
  affected desktop cases have passing evidence.
- Final renderer types pass in `.artifacts/linked-bundles-types-04.log`.
  Scenario/domain/child-fixture types pass in
  `.artifacts/linked-bundles-scenario-types-05.log`; a type-only test import was
  corrected after the desktop run to reference the original vendor declaration
  from the root test directory. Runtime test behavior is unchanged.
- Original locale, Harness, shell, API and Slot gates, and all three Slot tests,
  pass in `.artifacts/linked-bundles-gates-04.log`.
- All four final screenshots in `.artifacts/linked-bundles-desktop-tIQ9y7/` were
  inspected: native/Markdown export, the imported collection, and Chinese/light
  narrow presentation. The actual narrow renderer is 540 × 783. Dialog content
  stays inside the viewport and its actions remain reachable. The same directory's
  `evidence.json` records new identities, exact relocated Markdown, all three
  destination folders, no page errors and no remote-media requests.
- Product inputs are frozen in `.artifacts/linked-bundles-build-04-product-inputs.json`;
  final test inputs are in `.artifacts/linked-bundles-verification-inputs-06.json`.
  `.artifacts/linked-bundles-process-audit.json` confirms that all five private
  desktop launchers are terminal and no owned desktop processes remain.
  `.artifacts/linked-bundles-validation.json` records the aggregate boundaries.
  Tests use temporary workspaces/profiles and no model inference or daily settings.

## Preserved failures

Domain runs 01–03 retain a real canonical-link/resource classification defect,
a reference-offset field accidentally overriding a path, and test assertions
that were corrected to follow the original synchronous validation and containment
policy. Desktop run 01 reproduced an `undefined` optional field rejected by the
original JSON-only Harness bridge; the field is now omitted and covered by a
Client test. Run 02 reached actual cross-workspace import and failed because its
image selector also matched CodeMirror's inert selection buffers; the assertion
now locates the named actual image. No failed aggregate is represented as passing.

## Remaining boundaries

This is explicit original-format collection transfer between Rove workspaces.
It does not add publication, collaborative editing or synchronization. Only
authored local document links and supported local resource references are
collected. Linked records use saved versions; remote media is not fetched.
External changes after publication are ordinary document changes, not bundle
updates. Wider external-application interoperability, raw HTML/frontmatter
resource semantics, large-collection responsiveness, retained import archive
cleanup and broader platform/input/accessibility qualification remain open with
the rest of the three-layer program.
